package io.github.z0zero.ledgerx.shared.web.openapi;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.identity.Scopes;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import io.github.z0zero.ledgerx.testsupport.ApiUser;
import io.github.z0zero.ledgerx.testsupport.Browser;
import io.github.z0zero.ledgerx.testsupport.HashesPasswords;
import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import io.github.z0zero.ledgerx.testsupport.RunsSimulations;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import tools.jackson.core.PrettyPrinter;
import tools.jackson.core.util.DefaultIndenter;
import tools.jackson.core.util.DefaultPrettyPrinter;
import tools.jackson.core.util.Separators;
import tools.jackson.core.util.Separators.Spacing;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** The document has to describe what the application really does, and the committed copy has to be the current one. */
@HashesPasswords
@RunsSimulations
class OpenApiDocumentIT extends IntegrationTest {

    private static final Path COMMITTED = Path.of("../docs/api/openapi.json");

    private JsonNode document;
    private List<Operation> operations;

    @BeforeEach
    void readDocument() {
        document = anonymous().get("/v3/api-docs").getBody();
        operations = document.path("paths")
                .propertyStream()
                .flatMap(path -> path.getValue()
                        .propertyStream()
                        .map(method -> new Operation(
                                HttpMethod.valueOf(method.getKey().toUpperCase(Locale.ROOT)),
                                path.getKey(),
                                method.getValue())))
                .toList();
    }

    /** Clients are generated from the committed copy, so every change of the API has to show up in it. */
    @Test
    void theCommittedCopyIsCurrent() throws IOException {
        String current = JsonMapper.shared().writer().with(prettyPrinter()).writeValueAsString(document) + "\n";
        if (Boolean.getBoolean("openapi.update")) {
            Files.writeString(COMMITTED, current);
        }

        assertThat(COMMITTED).as("""
                        docs/api/openapi.json describes another API than the running application has.
                        If the change is intended, update the file from the directory backend with:
                        ./mvnw verify -Dit.test=OpenApiDocumentIT -Dopenapi.update=true
                        """).hasContent(current);
    }

    @Test
    void everyOperationHasANameAndASummary() {
        Set<String> tags = document.path("tags")
                .valueStream()
                .map(tag -> tag.path("name").asString())
                .collect(Collectors.toSet());

        assertThat(operations).isNotEmpty().allSatisfy(operation -> {
            assertThat(operation.id())
                    .as(
                            "springdoc numbers operations without an own operationId, and clients name their methods after it")
                    .matches("[a-z][A-Za-z]+");
            assertThat(operation.description().path("summary").asString()).isNotBlank();
            assertThat(tags)
                    .as("described tags")
                    .contains(operation.description().path("tags").path(0).asString());
        });
    }

    @Test
    void requiresATokenExactlyWhereTheApplicationDoes() {
        ApiUser anonymous = anonymous();

        assertThat(operations)
                .allSatisfy(operation -> assertThat(codeOf(operation.callAs(anonymous)) == ErrorCode.UNAUTHENTICATED)
                        .isEqualTo(operation.requiresToken()));
    }

    @Test
    void mentionsMissingPermissionsExactlyWhereTheyMatter() {
        ApiUser withoutSandbox = newUser(Scopes.WALLET);

        assertThat(operations)
                .allSatisfy(operation -> assertThat(codeOf(operation.callAs(withoutSandbox)) == ErrorCode.ACCESS_DENIED)
                        .isEqualTo(operation.responses().has("403")));
    }

    /** Every member of a response is required. In a request that would be wrong. */
    @Test
    void requestsAndResponsesUseDifferentRecords() {
        Set<String> sent = new HashSet<>();
        Set<String> received = new HashSet<>();
        operations.forEach(operation -> {
            collectSchemas(operation.description().path("requestBody"), sent);
            collectSchemas(operation.responses(), received);
        });

        assertThat(sent).isNotEmpty().doesNotContainAnyElementsOf(received);
    }

    @Test
    void answersLookAsDocumented() {
        ApiUser user = newUser();
        UUID source = user.openWallet("Source", 50_000);
        UUID destination = user.openWallet("Destination");

        ResponseEntity<JsonNode> posted = user.transfer(source, destination, 20_000, "transfer-1");
        assertDocumented("transfer", posted);
        assertDocumented("transfer", user.transfer(source, destination, 20_000, "transfer-1"));
        assertDocumented("transfer", user.transfer(source, destination, 90_000, "transfer-2"));
        assertDocumented("transfer", user.transfer(source, destination, 90_000, "transfer-2"));
        assertDocumented("topUpWallet", user.topUp(source, 1_000, "top-up-1"));
        assertDocumented("createWallet", user.post("/api/v1/wallets", Map.of("name", "Savings")));
        assertDocumented("listWallets", user.get("/api/v1/wallets"));
        assertDocumented("getWallet", user.get("/api/v1/wallets/" + source));
        assertDocumented("listWalletTransactions", user.get("/api/v1/wallets/" + source + "/transactions"));
        assertDocumented("searchTransactions", user.get("/api/v1/ledger/transactions"));
        assertDocumented(
                "getTransaction", user.get(posted.getHeaders().getLocation().toString()));
        assertDocumented("reconcileLedger", user.get("/api/v1/ledger/reconciliation"));
        assertDocumented("listActivity", user.get("/api/v1/activity"));
        assertDocumented("getSystemMetrics", user.get("/api/v1/system/metrics"));
    }

    @Test
    void sessionsLookAsDocumented() {
        Browser browser = new Browser(port);
        String email = UUID.randomUUID() + "@example.com";

        ResponseEntity<JsonNode> demo = browser.startDemo();
        assertDocumented("startDemo", demo);
        assertDocumented("getProfile", browser.user(demo).get("/api/v1/me"));
        assertDocumented("resetSandbox", browser.user(demo).post("/api/v1/sandbox/reset", Map.of()));
        assertDocumented("register", browser.register("Ayu", email, "correct horse battery"));
        assertDocumented("register", browser.register("Ayu", email, "correct horse battery"));
        assertDocumented("register", browser.register("", "nobody", "short"));
        assertDocumented("login", browser.login(email, "correct horse battery"));
        assertDocumented("login", browser.login(email, "wrong password"));
        assertDocumented("refresh", browser.refresh());
        assertDocumented("logout", browser.logout());
        assertDocumented("refresh", browser.refresh());
    }

    @Test
    void simulationsLookAsDocumented() {
        ApiUser user = newUser();
        JsonNode scenarios = user.get("/api/v1/sandbox/scenarios").getBody().path("scenarios");

        assertDocumented("listScenarios", user.get("/api/v1/sandbox/scenarios"));
        scenarios.forEach(scenario ->
                runAndCompare(user, Map.of("scenario", scenario.path("id"), "config", scenario.path("defaults"))));
        runAndCompare(user, Map.of("scenario", "LEDGER_RECONCILIATION", "config", Map.of("driftAmount", 7_000)));
        runAndCompare(
                user,
                Map.of("scenario", "LEDGER_RECONCILIATION", "config", Map.of("requestCount", 4, "amount", 60_000)));
        assertDocumented("listSimulations", user.get("/api/v1/sandbox/simulations"));
        assertDocumented("getSimulation", user.get("/api/v1/sandbox/simulations/" + UUID.randomUUID()));

        Map<String, Object> invalid = Map.of("scenario", "NORMAL_TRANSFER", "config", Map.of("requestCount", 2));
        assertDocumented("previewSimulation", user.post("/api/v1/sandbox/simulations/preview", invalid));
        assertDocumented("runSimulation", user.post("/api/v1/sandbox/simulations", invalid));
    }

    private void runAndCompare(ApiUser user, Map<String, Object> request) {
        assertDocumented("previewSimulation", user.post("/api/v1/sandbox/simulations/preview", request));
        ResponseEntity<JsonNode> run = user.post("/api/v1/sandbox/simulations", request);
        assertDocumented("runSimulation", run);
        assertDocumented(
                "getSimulation", user.get(run.getHeaders().getLocation().toString()));
    }

    @Test
    void problemsLookAsDocumented() {
        ApiUser user = newUser();
        UUID wallet = user.openWallet("Wallet", 1_000);
        UUID other = user.openWallet("Other wallet");

        assertDocumented("transfer", user.post("/api/v1/transfers", Map.of(), "transfer-1"));
        assertDocumented("transfer", user.post("/api/v1/transfers", Map.of("unknown", 1), "transfer-1"));
        assertDocumented("transfer", user.transfer(wallet, other, 1, "short"));
        assertDocumented("transfer", user.transfer(wallet, wallet, 1, "transfer-1"));
        assertDocumented("transfer", user.transfer(wallet, UUID.randomUUID(), 1, "transfer-1"));
        assertDocumented("topUpWallet", user.topUp(wallet, 2_000, "fund-" + wallet));
        assertDocumented("createWallet", user.post("/api/v1/wallets", Map.of("name", "WALLET")));
        assertDocumented("getWallet", user.get("/api/v1/wallets/not-an-id"));
        assertDocumented("getWallet", anonymous().get("/api/v1/wallets/" + wallet));
        assertDocumented("listWalletTransactions", user.get("/api/v1/wallets/" + wallet + "/transactions?size=0"));
        assertDocumented("getTransaction", user.get("/api/v1/ledger/transactions/" + UUID.randomUUID()));
        assertDocumented("getSystemMetrics", as(user, Scopes.WALLET).get("/api/v1/system/metrics"));
    }

    /** Checks an answer as strictly as a generated client: nothing is missing, unknown or unexpectedly null. */
    private void assertDocumented(String operationId, ResponseEntity<JsonNode> answer) {
        String status = String.valueOf(answer.getStatusCode().value());
        String where = operationId + " " + status;
        Operation operation = operations.stream()
                .filter(candidate -> candidate.id().equals(operationId))
                .findFirst()
                .orElseThrow();
        assertThat(operation.responses().propertyNames()).as(operationId).contains(status);
        JsonNode response = resolve(operation.responses().path(status));

        Set<String> headers = new HashSet<>(Set.of("X-Request-Id", "Location", "Retry-After", "Idempotency-Replayed"));
        headers.removeIf(name -> !answer.getHeaders().containsHeader(name));
        assertThat(response.path("headers").propertyNames()).as(where).containsAll(headers);
        response.path("headers").properties().forEach(header -> {
            if (resolve(header.getValue()).path("required").asBoolean(false)) {
                assertThat(headers).as(where).contains(header.getKey());
            }
        });

        if (answer.getBody() == null) {
            assertThat(response.has("content")).as(where).isFalse();
            return;
        }
        JsonNode content = response.path("content")
                .path(answer.getHeaders().getContentType().toString());
        assertMatches(where, answer.getBody(), content.path("schema"));
        if (answer.getStatusCode().isError()) {
            assertThat(content.path("examples").propertyNames())
                    .as(where)
                    .contains(codeOf(answer).name());
        }
    }

    private void assertMatches(String where, JsonNode value, JsonNode reference) {
        JsonNode schema = resolve(reference);
        if (schema.has("oneOf")) {
            // A record that may be null, or a value that is a number in one place and a word in another.
            Optional<JsonNode> alternative = schema.path("oneOf")
                    .valueStream()
                    .filter(candidate -> typesOf(resolve(candidate)).contains(typeOf(value)))
                    .findFirst();
            assertThat(alternative).as(where).isPresent();
            assertMatches(where, value, alternative.get());
            return;
        }
        assertThat(typesOf(schema)).as(where).contains(typeOf(value));
        if (schema.has("enum")) {
            assertThat(schema.path("enum")).as(where).contains(value);
        }
        if (value.isObject()) {
            JsonNode properties = schema.path("properties");
            assertThat(value.propertyNames())
                    .as(where)
                    .isSubsetOf(properties.propertyNames())
                    .containsAll(textsIn(schema.path("required")));
            value.properties()
                    .forEach(member -> assertMatches(
                            where + " " + member.getKey(), member.getValue(), properties.path(member.getKey())));
        } else if (value.isArray()) {
            value.forEach(item -> assertMatches(where, item, schema.path("items")));
        } else if (value.isString()) {
            switch (schema.path("format").asString("")) {
                case "uuid" -> UUID.fromString(value.asString());
                case "date-time" -> Instant.parse(value.asString());
                default -> {}
            }
        }
    }

    private static Set<String> typesOf(JsonNode schema) {
        JsonNode type = schema.path("type");
        Set<String> types = new HashSet<>(type.isArray() ? textsIn(type) : List.of(type.asString("missing")));
        if (types.contains("number")) {
            types.add("integer");
        }
        return types;
    }

    private static String typeOf(JsonNode value) {
        return value.isIntegralNumber() ? "integer" : value.getNodeType().name().toLowerCase(Locale.ROOT);
    }

    private static List<String> textsIn(JsonNode array) {
        return array.valueStream().map(JsonNode::asString).toList();
    }

    private JsonNode resolve(JsonNode node) {
        return node.has("$ref") ? document.at(node.path("$ref").asString().substring(1)) : node;
    }

    private void collectSchemas(JsonNode part, Set<String> found) {
        for (String reference : part.findValuesAsString("$ref")) {
            if (found.add(reference)) {
                collectSchemas(document.at(reference.substring(1)), found);
            }
        }
    }

    private static ErrorCode codeOf(ResponseEntity<JsonNode> response) {
        return response.getStatusCode().isError()
                ? ErrorCode.valueOf(response.getBody().path("code").asString())
                : null;
    }

    /** Two spaces and one value per line, like most tools write JSON. */
    private static PrettyPrinter prettyPrinter() {
        DefaultIndenter indenter = new DefaultIndenter("  ", "\n");
        Separators separators = Separators.createDefaultInstance()
                .withObjectNameValueSpacing(Spacing.AFTER)
                .withObjectEmptySeparator("")
                .withArrayEmptySeparator("");
        return new DefaultPrettyPrinter(separators).withObjectIndenter(indenter).withArrayIndenter(indenter);
    }

    private record Operation(HttpMethod method, String path, JsonNode description) {

        String id() {
            return description.path("operationId").asString();
        }

        JsonNode responses() {
            return description.path("responses");
        }

        boolean requiresToken() {
            return !description.has("security") || !description.path("security").isEmpty();
        }

        /** Sends a request that gets past the security filters at most, because its ids and its body are of no use. */
        ResponseEntity<JsonNode> callAs(ApiUser user) {
            String target = path.replaceAll("\\{\\w+}", UUID.randomUUID().toString());
            return method == HttpMethod.GET ? user.get(target) : user.send(method, target, Map.of(), headers -> {});
        }

        @Override
        public String toString() {
            return method + " " + path;
        }
    }
}
