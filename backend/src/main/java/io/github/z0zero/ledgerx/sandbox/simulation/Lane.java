package io.github.z0zero.ledgerx.sandbox.simulation;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;

/**
 * Requests of a plan that do the same thing.
 *
 * @param amount whole rupiah per request, null for requests that only read
 */
record Lane(
        TransferDirection direction, int count, @Nullable Long amount) {

    private record Kind(
            TransferDirection direction, @Nullable Long amount) {

        /** What a read reveals about the source wallet would travel the same way as its money. */
        static Kind of(PlannedRequest request) {
            return new Kind(
                    request.direction() == null ? TransferDirection.SOURCE_TO_DESTINATION : request.direction(),
                    request.amount());
        }
    }

    /** Keeps the order in which the kinds of requests first appear in the plan. */
    static List<Lane> of(List<PlannedRequest> requests) {
        return requests.stream()
                .collect(Collectors.groupingBy(Kind::of, LinkedHashMap::new, Collectors.summingInt(request -> 1)))
                .entrySet()
                .stream()
                .map(lane -> new Lane(
                        lane.getKey().direction(),
                        lane.getValue(),
                        lane.getKey().amount()))
                .toList();
    }
}
