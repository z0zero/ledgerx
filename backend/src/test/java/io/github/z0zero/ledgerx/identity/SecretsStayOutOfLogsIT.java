package io.github.z0zero.ledgerx.identity;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.z0zero.ledgerx.testsupport.IntegrationTest;
import java.io.IOException;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

@ExtendWith(OutputCaptureExtension.class)
class SecretsStayOutOfLogsIT extends IntegrationTest {

    /** The web server explains why it refuses a request that does not follow the standard. */
    @Test
    void anInvalidHeaderIsNotQuoted(CapturedOutput output) throws IOException {
        String secret = UUID.randomUUID().toString();
        try (Socket connection = new Socket("localhost", port)) {
            connection
                    .getOutputStream()
                    .write(
                            "GET /actuator/health HTTP/1.1\r\nHost: localhost\r\nCookie: ledgerx_session=%s\u0001\r\n\r\n"
                                    .formatted(secret)
                                    .getBytes(StandardCharsets.US_ASCII));

            assertThat(connection.getInputStream())
                    .asString(StandardCharsets.US_ASCII)
                    .startsWith("HTTP/1.1 400");
        }

        assertThat(output).doesNotContain(secret);
    }
}
