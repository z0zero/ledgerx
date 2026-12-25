package io.github.z0zero.ledgerx.sandbox.simulation;

import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.json.JsonMapper;

/** Sends the requests of a run and measures them. Requests of one phase wait at a gate and are released together. */
final class RequestDispatcher implements AutoCloseable {

    private static final Logger log = LoggerFactory.getLogger(RequestDispatcher.class);

    private final Clock clock;
    private final JsonMapper json;
    private final ExecutorService threads = Executors.newVirtualThreadPerTaskExecutor();

    /** One client per run. A pooled connection of an earlier run may have been closed by the server in the meantime. */
    private final HttpClient http = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .proxy(HttpClient.Builder.NO_PROXY)
            .executor(threads)
            .build();

    /** The same moment on two clocks: one can be compared with the timestamps of the ledger, the other measures. */
    private Instant releasedAt;

    private long releasedNanos;

    private RequestDispatcher(Clock clock, JsonMapper json) {
        this.clock = clock;
        this.json = json;
    }

    /** Sends one phase after the other and returns when every request has been answered or given up. */
    static RequestLog dispatch(List<List<PreparedRequest>> phases, Clock clock, JsonMapper json)
            throws InterruptedException {
        try (var dispatcher = new RequestDispatcher(clock, json)) {
            List<Exchange> exchanges = new ArrayList<>();
            for (List<PreparedRequest> phase : phases) {
                exchanges.addAll(dispatcher.sendTogether(phase));
            }
            return new RequestLog(dispatcher.releasedAt, exchanges);
        }
    }

    private List<Exchange> sendTogether(List<PreparedRequest> requests) throws InterruptedException {
        CountDownLatch arrived = new CountDownLatch(requests.size());
        CountDownLatch gate = new CountDownLatch(1);
        List<Future<Exchange>> pending = requests.stream()
                .map(request -> threads.submit(() -> {
                    arrived.countDown();
                    gate.await();
                    return send(request);
                }))
                .toList();
        arrived.await();
        if (releasedAt == null) {
            releasedAt = clock.instant();
            releasedNanos = System.nanoTime();
        }
        gate.countDown();
        List<Exchange> exchanges = new ArrayList<>();
        for (Future<Exchange> exchange : pending) {
            try {
                exchanges.add(exchange.get());
            } catch (ExecutionException exception) {
                throw new IllegalStateException("A request of a simulation could not be sent", exception);
            }
        }
        return exchanges;
    }

    private Exchange send(PreparedRequest request) throws InterruptedException {
        long start = System.nanoTime() - releasedNanos;
        HttpResponse<String> response = responseTo(request.http());
        long end = System.nanoTime() - releasedNanos;
        return new Exchange(
                request.planned(),
                request.shown(),
                response == null ? null : Answer.of(ReceivedResponse.of(response), json),
                new Interval(start, end));
    }

    /** @return null if the server did not answer in time or at all */
    private @Nullable HttpResponse<String> responseTo(HttpRequest request) throws InterruptedException {
        CompletableFuture<HttpResponse<String>> response = http.sendAsync(request, BodyHandlers.ofString());
        try {
            // The client applies the timeout of a request only until the headers arrive. This covers the body as well.
            return response.get(request.timeout().orElseThrow().toMillis(), TimeUnit.MILLISECONDS);
        } catch (ExecutionException | TimeoutException exception) {
            response.cancel(true);
            log.warn("No answer to {} {}: {}", request.method(), request.uri().getPath(), exception.toString());
            return null;
        }
    }

    @Override
    public void close() {
        http.close();
        threads.close();
    }
}
