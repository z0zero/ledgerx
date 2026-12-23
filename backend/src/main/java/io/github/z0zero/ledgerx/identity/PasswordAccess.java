package io.github.z0zero.ledgerx.identity;

import io.github.z0zero.ledgerx.shared.web.ApiException;
import io.github.z0zero.ledgerx.shared.web.ErrorCode;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Accounts with an email address and a password. Passwords are processed before a database transaction starts, because they
 * are the slowest part of the request and would occupy a connection all the time.
 */
@Service
class PasswordAccess {

    private final Users users;
    private final Passwords passwords;
    private final LoginThrottle throttle;
    private final Sessions sessions;
    private final TransactionTemplate transaction;

    PasswordAccess(
            Users users,
            Passwords passwords,
            LoginThrottle throttle,
            Sessions sessions,
            TransactionTemplate transaction) {
        this.users = users;
        this.passwords = passwords;
        this.throttle = throttle;
        this.sessions = sessions;
        this.transaction = transaction;
    }

    StartedSession register(String email, String displayName, String password, @Nullable String previousToken) {
        requireUnused(email);
        String passwordHash = passwords.hash(password);
        try {
            return transaction.execute(status -> {
                UUID userId = users.createRegisteredUser(email, displayName, passwordHash)
                        .userId();
                return sessions.start(userId, previousToken);
            });
        } catch (DataIntegrityViolationException exception) {
            // Two requests can find the same address unused. The unique index then lets only one of them in.
            requireUnused(email);
            throw exception;
        }
    }

    private void requireUnused(String email) {
        if (users.findByEmail(email).isPresent()) {
            throw new ApiException(
                    ErrorCode.EMAIL_ALREADY_REGISTERED,
                    "An account with this email address already exists. Sign in instead.");
        }
    }

    StartedSession signIn(String email, String password, @Nullable String previousToken) {
        User user = throttle.attempt(email, () -> findByCredentials(email, password))
                .orElseThrow(() -> new ApiException(
                        ErrorCode.INVALID_CREDENTIALS, "The email address or the password is not correct."));
        return sessions.start(user.getId(), previousToken);
    }

    private Optional<User> findByCredentials(String email, String password) {
        Optional<User> user = users.findByEmail(email);
        boolean verified =
                passwords.matches(password, user.map(User::passwordHash).orElse(null));
        return verified ? user : Optional.empty();
    }
}
