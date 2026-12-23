package io.github.z0zero.ledgerx.wallet;

import io.github.z0zero.ledgerx.activity.ActivityItem;
import io.github.z0zero.ledgerx.activity.ActivitySource;
import io.github.z0zero.ledgerx.wallet.WalletEntity.Purpose;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Component;

@Component
class WalletActivity implements ActivitySource {

    private final WalletRepository wallets;

    WalletActivity(WalletRepository wallets) {
        this.wallets = wallets;
    }

    @Override
    public List<ActivityItem> recent(UUID workspaceId, int limit) {
        return wallets
                .findByWorkspaceIdAndPurposeOrderByCreatedAtDescIdDesc(workspaceId, Purpose.STANDARD, Limit.of(limit))
                .stream()
                .map(wallet -> new ActivityItem(
                        wallet.getId().toString(),
                        ActivityItem.Kind.WALLET_CREATED,
                        wallet.createdAt(),
                        "Wallet created",
                        wallet.name(),
                        null,
                        null,
                        null,
                        wallet.getId(),
                        null,
                        null))
                .toList();
    }
}
