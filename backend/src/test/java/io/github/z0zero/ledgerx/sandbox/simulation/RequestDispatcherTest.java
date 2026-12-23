package io.github.z0zero.ledgerx.sandbox.simulation;

import static org.assertj.core.api.Assertions.assertThat;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.URI;
import java.net.http.HttpRequest;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Sends requests to a server whose behaviour the tests control. */
class RequestDispatcherTest {

    private static final Duration PATIENT = Duration.ofSeconds(10);
    private static final Duration IMPATIENT = Duration.ofMillis(300);
    private static final Clock CLOCK = Clock.fixed(Samples.RELEASED_AT, ZoneOffset.UTC);

    private final ExecutorService serverThreads = Executors.newVirtualThreadPerTaskExecutor();
    private final CountDownLatch testEnded = new CountDownLatch(1);
    private HttpServer server;

    @BeforeEach
    void startServer() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 100);
        server.setExecutor(serverThreads);
        server.start();
    }

    @AfterEach
    void stopServer() {
        testEnded.countDown();
        server.stop(0);
        serverThreads.shutdownNow();
    }

    /** The server answers nobody before all have arrived. Requests sent one after the other would never get an answer. */
    @Test
    void sendsTheRequestsOfAPhaseAtTheSameTime() throws InterruptedException {
        CountDownLatch arrivals = new CountDownLatch(50);
        handle("/race", exchange -> {
            arrivals.countDown();
            if (await(arrivals)) {
                answer(exchange, 201, "{}");
            }
        });

        RequestLog log = dispatch(List.of(requests(1, 50, "/race", PATIENT)));

        assertThat(log.exchanges())
                .hasSize(50)
                .allSatisfy(exchange -> assertThat(exchange.answer().status()).isEqualTo(201));
        assertThat(Interval.peakOverlap(log.intervals())).isEqualTo(50);
    }

    @Test
    void finishesAPhaseBeforeTheNextOneStarts() throws InterruptedException {
        handle("/slow", exchange -> {
            pause(Duration.ofMillis(100));
            answer(exchange, 201, "{}");
        });
        handle("/fast", exchange -> answer(exchange, 201, "{}"));

        RequestLog log = dispatch(List.of(requests(1, 3, "/slow", PATIENT), requests(4, 5, "/fast", PATIENT)));

        long firstPhaseEnd = log.intervals().subList(0, 3).stream()
                .mapToLong(Interval::end)
                .max()
                .orElseThrow();
        assertThat(log.intervals().subList(3, 5))
                .allSatisfy(interval -> assertThat(interval.start()).isGreaterThanOrEqualTo(firstPhaseEnd));
        assertThat(log.exchanges())
                .extracting(exchange -> exchange.planned().sequence())
                .containsExactly(1, 2, 3, 4, 5);
    }

    @Test
    void measuresFromTheReleaseOfTheFirstRequest() throws InterruptedException {
        handle("/slow", exchange -> {
            pause(Duration.ofMillis(50));
            answer(exchange, 201, "{}");
        });

        RequestLog log = dispatch(List.of(requests(1, 1, "/slow", PATIENT)));

        assertThat(log.releasedAt()).isEqualTo(Samples.RELEASED_AT);
        assertThat(log.intervals()).singleElement().satisfies(interval -> {
            assertThat(interval.start()).isNotNegative();
            assertThat(interval.duration())
                    .isGreaterThanOrEqualTo(Duration.ofMillis(50).toNanos());
        });
        assertThat(log.durationMs())
                .isEqualTo(Milliseconds.of(log.intervals().getFirst().end()));
    }

    @Test
    void keepsWhatTheServerAnswered() throws InterruptedException {
        handle("/transfer", exchange -> {
            exchange.getResponseHeaders().add("X-Request-Id", "req_server");
            exchange.getResponseHeaders().add("Set-Cookie", "session=secret");
            exchange.getResponseHeaders().add("X-Internal", "secret");
            answer(exchange, 422, "{\"code\":\"INSUFFICIENT_FUNDS\"}");
        });

        RequestLog log = dispatch(List.of(requests(1, 1, "/transfer", PATIENT)));

        assertThat(log.requestIds()).containsExactly("req_server");
        assertThat(log.exchanges().getFirst().answer().response())
                .isEqualTo(new ReceivedResponse(
                        422,
                        List.of(new HttpHeader("X-Request-Id", "req_server")),
                        "{\"code\":\"INSUFFICIENT_FUNDS\"}"));
    }

    @Test
    void givesUpOnRequestsThatAreNotAnswered() throws InterruptedException {
        handle("/silent", exchange -> await(testEnded));
        handle("/fast", exchange -> answer(exchange, 201, "{}"));

        RequestLog log = dispatch(List.of(List.of(
                request(1, "/silent", IMPATIENT), request(2, "/fast", PATIENT), request(3, "/silent", IMPATIENT))));

        assertThat(log.exchanges())
                .extracting(exchange -> exchange.answer() == null)
                .containsExactly(true, false, true);
        assertThat(log.intervals().getFirst().duration()).isGreaterThanOrEqualTo(IMPATIENT.toNanos());
        assertThat(log.requestIds()).isEmpty();
    }

    @Test
    void givesUpOnAnswersThatNeverEnd() throws InterruptedException {
        handle("/endless", exchange -> {
            exchange.sendResponseHeaders(200, 0);
            exchange.getResponseBody().write('{');
            exchange.getResponseBody().flush();
            await(testEnded);
        });

        RequestLog log = dispatch(List.of(requests(1, 1, "/endless", IMPATIENT)));

        assertThat(log.exchanges().getFirst().answer()).isNull();
    }

    @Test
    void reportsAServerThatCannotBeReached() throws IOException, InterruptedException {
        int closedPort;
        try (ServerSocket socket = new ServerSocket(0)) {
            closedPort = socket.getLocalPort();
        }
        URI nowhere = URI.create("http://127.0.0.1:" + closedPort + "/");

        RequestLog log = dispatch(List.of(List.of(request(1, nowhere, PATIENT), request(2, nowhere, PATIENT))));

        assertThat(log.exchanges())
                .hasSize(2)
                .allSatisfy(exchange -> assertThat(exchange.answer()).isNull());
    }

    private static RequestLog dispatch(List<List<PreparedRequest>> phases) throws InterruptedException {
        return RequestDispatcher.dispatch(phases, CLOCK, Samples.JSON);
    }

    private List<PreparedRequest> requests(int first, int last, String path, Duration timeout) {
        return IntStream.rangeClosed(first, last)
                .mapToObj(sequence -> request(sequence, path, timeout))
                .toList();
    }

    private PreparedRequest request(int sequence, String path, Duration timeout) {
        return request(
                sequence, URI.create("http://127.0.0.1:" + server.getAddress().getPort() + path), timeout);
    }

    private static PreparedRequest request(int sequence, URI uri, Duration timeout) {
        HttpRequest http = HttpRequest.newBuilder(uri).timeout(timeout).build();
        return new PreparedRequest(Samples.transfer(sequence, sequence), http, SentRequest.of(http, null));
    }

    private void handle(String path, HttpHandler handler) {
        server.createContext(path, handler);
    }

    private static void answer(HttpExchange exchange, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }

    private static boolean await(CountDownLatch latch) {
        try {
            return latch.await(20, TimeUnit.SECONDS);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    private static void pause(Duration duration) {
        try {
            Thread.sleep(duration);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
        }
    }
}
