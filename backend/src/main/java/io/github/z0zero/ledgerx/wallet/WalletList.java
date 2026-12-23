package io.github.z0zero.ledgerx.wallet;

import java.util.List;

/** @param totalBalance sum of the listed balances, read at the same moment */
public record WalletList(List<Wallet> wallets, long totalBalance) {}
