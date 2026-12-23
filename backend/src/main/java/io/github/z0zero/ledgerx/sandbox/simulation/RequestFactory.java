package io.github.z0zero.ledgerx.sandbox.simulation;

import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import tools.jackson.databind.json.JsonMapper;

/** Writes the HTTP requests of one run, with its wallets, its access token and fresh idempotency keys. */
final class RequestFactory {

    private static final Duration TIMEOUT = Duration.ofSeconds(15);

    private record TransferBody(UUID sourceWalletId, UUID destinationWalletId, long amount) {}

    private final URI server;
    private final StartedRun run;
    private final String accessToken;
    private final JsonMapper json;
    private final Map<Integer, String> idempotencyKeys = new HashMap<>();

    RequestFactory(URI server, StartedRun run, String accessToken, JsonMapper json) {
        this.server = server;
        this.run = run;
        this.accessToken = accessToken;
        this.json = json;
    }

    /** Everything is written before the first request is sent, so that sending is all that is left to do. */
    List<List<PreparedRequest>> prepareAll() {
        return run.plan().phases().stream()
                .map(phase -> phase.requests().stream().map(this::prepare).toList())
                .toList();
    }

    private PreparedRequest prepare(PlannedRequest planned) {
        return switch (planned.action()) {
            case TRANSFER -> transfer(planned);
            case READ_WALLET -> read(planned, "/api/v1/wallets/" + run.source().id());
            case READ_HISTORY -> read(planned, "/api/v1/wallets/" + run.source().id() + "/transactions");
        };
    }

    private PreparedRequest read(PlannedRequest planned, String path) {
        HttpRequest request = authenticated(planned, path).GET().build();
        return new PreparedRequest(planned, request, SentRequest.of(request, null));
    }

    private PreparedRequest transfer(PlannedRequest planned) {
        String body = json.writeValueAsString(
                switch (planned.direction()) {
                    case SOURCE_TO_DESTINATION ->
                        new TransferBody(run.source().id(), run.destination().id(), planned.amount());
                    case DESTINATION_TO_SOURCE ->
                        new TransferBody(run.destination().id(), run.source().id(), planned.amount());
                });
        HttpRequest.Builder request = authenticated(planned, "/api/v1/transfers")
                .header(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
                .header(
                        HttpHeader.IDEMPOTENCY_KEY,
                        idempotencyKeys.computeIfAbsent(
                                planned.keyNumber(), number -> UUID.randomUUID().toString()))
                .POST(BodyPublishers.ofString(body));
        if (planned.fault() != null) {
            request.header(HttpHeader.SANDBOX_FAULT, planned.fault().name());
        }
        HttpRequest finished = request.build();
        return new PreparedRequest(planned, finished, SentRequest.of(finished, body));
    }

    private HttpRequest.Builder authenticated(PlannedRequest planned, String path) {
        HttpRequest.Builder request =
                HttpRequest.newBuilder(server.resolve(path)).timeout(TIMEOUT);
        if (planned.probe() == Probe.NO_TOKEN) {
            return request;
        }
        String token = planned.probe() == Probe.FORGED_TOKEN
                ? ForgedToken.claiming(run.sourceOwnerId(), accessToken, json)
                : accessToken;
        return request.header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
    }
}
