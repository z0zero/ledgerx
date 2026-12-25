package io.github.z0zero.ledgerx.sandbox.simulation;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

class IntervalTest {

    @Test
    void nothingOverlapsWithoutRequests() {
        assertThat(Interval.peakOverlap(List.of())).isZero();
        assertThat(Interval.peakOverlap(List.of(new Interval(5, 10)))).isEqualTo(1);
    }

    @Test
    void requestsThatFollowEachOtherDoNotOverlap() {
        assertThat(Interval.peakOverlap(List.of(new Interval(0, 10), new Interval(10, 20), new Interval(25, 30))))
                .isEqualTo(1);
    }

    @Test
    void countsTheRequestsThatShareAMoment() {
        assertThat(Interval.peakOverlap(List.of(new Interval(0, 10), new Interval(9, 20))))
                .isEqualTo(2);
        assertThat(Interval.peakOverlap(List.of(new Interval(3, 4), new Interval(0, 100), new Interval(3, 4))))
                .isEqualTo(3);
    }

    /** Each of the short requests overlaps with the long one, but not with each other. */
    @Test
    void doesNotAddUpRequestsThatOverlapAtDifferentMoments() {
        assertThat(Interval.peakOverlap(List.of(
                        new Interval(0, 100), new Interval(10, 20), new Interval(30, 40), new Interval(50, 60))))
                .isEqualTo(2);
    }
}
