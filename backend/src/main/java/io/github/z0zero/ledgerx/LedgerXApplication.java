package io.github.z0zero.ledgerx;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class LedgerXApplication {

    public static void main(String[] args) {
        SpringApplication.run(LedgerXApplication.class, args);
    }
}
