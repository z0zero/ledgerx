package io.github.z0zero.ledgerx.activity;

import java.util.List;
import java.util.UUID;

/** Implemented by modules that contribute to the activity feed, so the feed does not depend on them. */
public interface ActivitySource {

    /** The latest items of a workspace, newest first, at most {@code limit}. */
    List<ActivityItem> recent(UUID workspaceId, int limit);
}
