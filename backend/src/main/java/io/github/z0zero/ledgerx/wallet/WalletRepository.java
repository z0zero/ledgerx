package io.github.z0zero.ledgerx.wallet;

import io.github.z0zero.ledgerx.wallet.WalletEntity.Purpose;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;

/** Every query names the workspace, so a wallet of another user cannot be found even by its id. */
interface WalletRepository extends Repository<WalletEntity, UUID> {

    WalletEntity saveAndFlush(WalletEntity wallet);

    Optional<WalletEntity> findByWorkspaceIdAndId(UUID workspaceId, UUID id);

    List<WalletEntity> findByWorkspaceIdAndPurposeOrderByCreatedAtAscIdAsc(UUID workspaceId, Purpose purpose);

    List<WalletEntity> findByWorkspaceIdAndPurposeOrderByCreatedAtDescIdDesc(
            UUID workspaceId, Purpose purpose, Limit limit);

    long countByWorkspaceIdAndPurpose(UUID workspaceId, Purpose purpose);

    /** Compares names with the function of the unique index, because others disagree about rare letters such as the Kelvin sign. */
    @Query("""
            select count(w) > 0
              from WalletEntity w
             where w.workspaceId = :workspaceId and w.purpose = :purpose and lower(w.name) = lower(:name)
            """)
    boolean isNameTaken(UUID workspaceId, Purpose purpose, String name);
}
