package io.github.z0zero.ledgerx.identity;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;

interface AuthSessionRepository extends Repository<AuthSession, UUID> {

    AuthSession saveAndFlush(AuthSession session);

    /** The user behind a session that has neither expired nor been revoked. */
    @Query("""
            select u from AuthSession s join User u on u.id = s.userId
             where s.tokenHash = :tokenHash and s.revokedAt is null and s.expiresAt > :now
            """)
    Optional<User> findUser(String tokenHash, Instant now);

    @Modifying
    @Query("update AuthSession s set s.revokedAt = :now where s.tokenHash = :tokenHash and s.revokedAt is null")
    void revoke(String tokenHash, Instant now);
}
