package io.github.z0zero.ledgerx.wallet;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

public record WalletList(
        List<Wallet> wallets,

        @Schema(description = "Sum of the listed balances, read at the same moment.")
        long totalBalance) {}
