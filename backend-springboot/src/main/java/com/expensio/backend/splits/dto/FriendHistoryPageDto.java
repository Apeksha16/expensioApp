package com.expensio.backend.splits.dto;

import java.util.List;

public record FriendHistoryPageDto(
        List<FriendHistoryItemDto> items,
        String nextCursor,
        boolean hasMore
) {
}
