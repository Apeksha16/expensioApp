package com.expensio.backend.notifications.controller;

import com.expensio.backend.common.dto.ApiResponse;
import com.expensio.backend.notifications.dto.NotificationItemDto;
import com.expensio.backend.notifications.dto.NotificationPageDto;
import com.expensio.backend.notifications.service.NotificationService;
import com.expensio.backend.security.UserPrincipal;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/notifications")
public class NotificationController {

    private final NotificationService notificationService;

    public NotificationController(NotificationService notificationService) {
        this.notificationService = notificationService;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<NotificationPageDto>> list(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) String cursor,
            @RequestParam(required = false) Integer limit) {
        return ResponseEntity.ok(ApiResponse.ok(
                "Notifications retrieved successfully",
                notificationService.list(principal.getUserId(), cursor, limit)
        ));
    }

    @GetMapping("/unread-count")
    public ResponseEntity<ApiResponse<Map<String, Long>>> unreadCount(@AuthenticationPrincipal UserPrincipal principal) {
        return ResponseEntity.ok(ApiResponse.ok(
                "Unread count retrieved successfully",
                Map.of("unreadCount", notificationService.unreadCount(principal.getUserId()))
        ));
    }

    @PostMapping("/{notificationId}/read")
    public ResponseEntity<ApiResponse<NotificationItemDto>> markRead(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID notificationId) {
        return ResponseEntity.ok(ApiResponse.ok(
                "Notification marked read",
                notificationService.markRead(principal.getUserId(), notificationId)
        ));
    }

    @PostMapping("/read-all")
    public ResponseEntity<ApiResponse<Map<String, Integer>>> markAllRead(@AuthenticationPrincipal UserPrincipal principal) {
        int updated = notificationService.markAllRead(principal.getUserId());
        return ResponseEntity.ok(ApiResponse.ok(
                "Notifications marked read",
                Map.of("updated", updated)
        ));
    }
}
