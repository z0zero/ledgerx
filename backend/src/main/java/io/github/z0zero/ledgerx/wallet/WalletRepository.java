package io.github.z0zero.ledgerx.wallet;

import io.github.z0zero.ledgerx.wallet.WalletEntity.Purpose;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Limit;
import org.springframework.data.repository.Repository;

/** Every query names the workspace, so a wallet of another user cannot be found even by its id. */
interface WalletRepository extends Repository<WalletEntity, UUID> {

    WalletEntity saveAndFlush(WalletEntity wallet);

    Optional<WalletEntity> findByWorkspaceIdAndId(UUID workspaceId, UUID id);

    List<WalletEntity> findByWorkspaceIdAndPurposeOrderByCreatedAtAscIdAsc(UUID workspaceId, Purpose purpose);

    List<WalletEntity> findByWorkspaceIdAndPurposeOrderByCreatedAtDescIdDesc(
            UUID workspaceId, Purpose purpose, Limit limit);

    long countByWorkspaceIdAndPurpose(UUID workspaceId, Purpose purpose);

    boolean existsByWorkspaceIdAndPurposeAndNameIgnoreCase(UUID workspaceId, Purpose purpose, String name);
}
