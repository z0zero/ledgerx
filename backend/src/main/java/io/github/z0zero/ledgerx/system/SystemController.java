package io.github.z0zero.ledgerx.system;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/system")
@Tag(name = "System")
class SystemController {

    private final SystemMonitor monitor;

    SystemController(SystemMonitor monitor) {
        this.monitor = monitor;
    }

    @GetMapping("/metrics")
    @Operation(operationId = "getSystemMetrics", summary = "Measure the running application", description = """
                    Traffic covers the API requests of the last five minutes, including those sent by simulations. Requests to \
                    `/api/v1/system` and `/api/v1/sandbox` are not counted.

                    A declined transfer is a correct answer, so it is not a client error. Faults injected by a simulation are \
                    counted apart from server errors.""")
    SystemMetrics metrics() {
        return monitor.measure();
    }
}
