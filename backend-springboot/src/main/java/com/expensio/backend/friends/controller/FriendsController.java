package com.expensio.backend.friends.controller;

import com.expensio.backend.common.dto.ApiResponse;
import com.expensio.backend.friends.dto.FriendSearchResponse;
import com.expensio.backend.friends.dto.FriendsListResponse;
import com.expensio.backend.friends.dto.FriendshipResponseDto;
import com.expensio.backend.friends.dto.RemovalPreflightResponse;
import com.expensio.backend.friends.dto.SendFriendRequestDto;
import com.expensio.backend.friends.service.FriendsCommandService;
import com.expensio.backend.friends.service.FriendsReadService;
import com.expensio.backend.security.UserPrincipal;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/friends")
public class FriendsController {

    private final FriendsReadService friendsReadService;
    private final FriendsCommandService friendsCommandService;

    public FriendsController(FriendsReadService friendsReadService, FriendsCommandService friendsCommandService) {
        this.friendsReadService = friendsReadService;
        this.friendsCommandService = friendsCommandService;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<FriendsListResponse>> listFriends(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(value = "cursor", required = false) String cursor,
            @RequestParam(value = "limit", required = false) Integer limit) {

        FriendsListResponse body = friendsReadService.listFriends(principal.getUserId(), cursor, limit);
        return ResponseEntity.ok(ApiResponse.ok("Friends retrieved successfully", body));
    }

    @GetMapping("/search")
    public ResponseEntity<ApiResponse<FriendSearchResponse>> searchUsers(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(value = "q", required = false) String query,
            @RequestParam(value = "cursor", required = false) String cursor,
            @RequestParam(value = "limit", required = false) Integer limit) {

        FriendSearchResponse body = friendsReadService.searchUsers(principal.getUserId(), query, cursor, limit);
        return ResponseEntity.ok(ApiResponse.ok("Friend search completed", body));
    }

    @PostMapping("/requests")
    public ResponseEntity<ApiResponse<FriendshipResponseDto>> sendRequest(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody SendFriendRequestDto request) {

        FriendshipResponseDto response = friendsCommandService.sendRequest(
                principal.getUserId(),
                request.addresseeId()
        );
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok("Friend request sent", response));
    }

    @PostMapping("/{friendshipId}/accept")
    public ResponseEntity<ApiResponse<FriendshipResponseDto>> acceptRequest(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable("friendshipId") UUID friendshipId) {

        FriendshipResponseDto response = friendsCommandService.acceptRequest(principal.getUserId(), friendshipId);
        return ResponseEntity.ok(ApiResponse.ok("Friend request accepted", response));
    }

    @GetMapping("/{friendshipId}/removal-preflight")
    public ResponseEntity<ApiResponse<RemovalPreflightResponse>> removalPreflight(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable("friendshipId") UUID friendshipId) {

        RemovalPreflightResponse body = friendsCommandService.removalPreflight(principal.getUserId(), friendshipId);
        return ResponseEntity.ok(ApiResponse.ok("Removal preflight completed", body));
    }

    @DeleteMapping("/{friendshipId}")
    public ResponseEntity<ApiResponse<Void>> deleteFriendship(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable("friendshipId") UUID friendshipId) {

        friendsCommandService.deleteFriendship(principal.getUserId(), friendshipId);
        return ResponseEntity.ok(ApiResponse.ok("Friendship removed", null));
    }
}
