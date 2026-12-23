package io.github.z0zero.ledgerx.ledger;

import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
class LedgerConfiguration {

    @Bean
    @ConditionalOnMissingBean
    PostingCheckpoints postingCheckpoints() {
        return (stage, transactionId) -> {};
    }
}
