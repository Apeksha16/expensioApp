package com.expensio.backend.splits.controller;

import com.expensio.backend.security.UserPrincipal;
import com.expensio.backend.splits.dto.*;
import com.expensio.backend.splits.service.SplitGroupService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping({"/api/v1/splits/groups", "/v1/splits/groups"})
public class SplitGroupController {

    private final SplitGroupService groupService;

    public SplitGroupController(SplitGroupService groupService) {
        this.groupService = groupService;
    }

    @PostMapping
    public ResponseEntity<SplitGroupDto> createGroup(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody CreateSplitGroupRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(groupService.createGroup(principal.getUserId(), request));
    }

    @GetMapping
    public ResponseEntity<List<SplitGroupDto>> listGroups(@AuthenticationPrincipal UserPrincipal principal) {
        return ResponseEntity.ok(groupService.listGroups(principal.getUserId()));
    }

    @GetMapping("/{groupId}")
    public ResponseEntity<SplitGroupDto> getGroup(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID groupId) {
        return ResponseEntity.ok(groupService.getGroup(principal.getUserId(), groupId));
    }

    @PostMapping("/{groupId}/members")
    public ResponseEntity<SplitGroupDto> addMember(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID groupId,
            @Valid @RequestBody AddGroupMemberRequest request) {
        return ResponseEntity.ok(groupService.addMember(principal.getUserId(), groupId, request.participantId()));
    }

    @DeleteMapping("/{groupId}/members/{participantId}")
    public ResponseEntity<Void> removeMember(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID groupId,
            @PathVariable UUID participantId) {
        groupService.removeMember(principal.getUserId(), groupId, participantId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{groupId}/simplify")
    public ResponseEntity<GroupSimplifyResponse> simplify(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID groupId) {
        return ResponseEntity.ok(groupService.simplifyGroupDebts(principal.getUserId(), groupId));
    }
}
