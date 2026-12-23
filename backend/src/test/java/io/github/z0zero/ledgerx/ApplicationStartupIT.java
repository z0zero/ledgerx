package io.github.z0zero.ledgerx;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import org.junit.jupiter.api.Test;

class ApplicationStartupIT extends IntegrationTest {

    @Test
    void connectsWithTheLeastPrivilegeRoleAndBoundedWaits() {
        assertThat(jdbc.sql("select current_user").query(String.class).single()).isEqualTo("ledgerx_app");
        assertThat(jdbc.sql("show lock_timeout").query(String.class).single()).isEqualTo("5s");
        assertThat(jdbc.sql("show statement_timeout").query(String.class).single())
                .isEqualTo("15s");
    }
}
