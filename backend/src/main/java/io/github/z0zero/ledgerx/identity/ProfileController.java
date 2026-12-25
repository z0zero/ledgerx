package io.github.z0zero.ledgerx.identity;

import io.github.z0zero.ledgerx.shared.web.CurrentUserId;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/me")
@Tag(name = "Authentication")
class ProfileController {

    private final Users users;

    ProfileController(Users users) {
        this.users = users;
    }

    @GetMapping
    @Operation(operationId = "getProfile", summary = "Get your profile")
    UserProfile me(@CurrentUserId UUID userId) {
        return users.profile(userId);
    }
}
