package com.expensio.backend.splits.service;

import com.expensio.backend.friends.domain.Friendship;
import com.expensio.backend.friends.domain.FriendshipStatus;
import com.expensio.backend.friends.domain.GuestProfile;
import com.expensio.backend.friends.domain.Participant;
import com.expensio.backend.friends.domain.ParticipantKind;
import com.expensio.backend.friends.repository.FriendshipRepository;
import com.expensio.backend.friends.repository.GuestRepository;
import com.expensio.backend.friends.repository.ParticipantRepository;
import com.expensio.backend.splits.exception.SplitApiException;
import com.expensio.backend.splits.exception.SplitErrorCode;
import com.expensio.backend.splits.repository.SplitGroupMemberRepository;
import com.expensio.backend.user.User;
import com.expensio.backend.user.UserRepository;
import org.springframework.stereotype.Component;

import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

@Component
public class SplitParticipantResolver {

    private final ParticipantRepository participantRepository;
    private final UserRepository userRepository;
    private final GuestRepository guestRepository;
    private final FriendshipRepository friendshipRepository;
    private final SplitGroupMemberRepository groupMemberRepository;

    public SplitParticipantResolver(
            ParticipantRepository participantRepository,
            UserRepository userRepository,
            GuestRepository guestRepository,
            FriendshipRepository friendshipRepository,
            SplitGroupMemberRepository groupMemberRepository) {
        this.participantRepository = participantRepository;
        this.userRepository = userRepository;
        this.guestRepository = guestRepository;
        this.friendshipRepository = friendshipRepository;
        this.groupMemberRepository = groupMemberRepository;
    }

    public Map<UUID, ParticipantInfo> resolveAll(Collection<UUID> participantIds) {
        if (participantIds == null || participantIds.isEmpty()) {
            return Map.of();
        }
        Set<UUID> uniqueIds = new HashSet<>(participantIds);
        Map<UUID, Participant> participantsById = participantRepository.findAllById(uniqueIds).stream()
                .collect(Collectors.toMap(Participant::getId, Function.identity()));
        Map<UUID, User> usersById = userRepository.findAllById(uniqueIds).stream()
                .collect(Collectors.toMap(User::getId, Function.identity()));
        Map<UUID, GuestProfile> guestsById = guestRepository.findAllById(uniqueIds).stream()
                .collect(Collectors.toMap(GuestProfile::getId, Function.identity()));

        Map<UUID, ParticipantInfo> resolved = new HashMap<>();
        for (UUID id : uniqueIds) {
            Participant p = participantsById.get(id);
            boolean isGuest = p != null && p.getKind() == ParticipantKind.GUEST;
            if (!isGuest && guestsById.containsKey(id)) {
                isGuest = true;
            }
            String displayName = "User";
            if (isGuest && guestsById.containsKey(id)) {
                displayName = guestsById.get(id).getName();
            } else if (usersById.containsKey(id) && usersById.get(id).getName() != null) {
                displayName = usersById.get(id).getName();
            }
            resolved.put(id, new ParticipantInfo(id, displayName, isGuest));
        }
        return resolved;
    }

    public boolean isGuest(UUID participantId) {
        return participantRepository.findById(participantId)
                .map(p -> p.getKind() == ParticipantKind.GUEST)
                .orElseGet(() -> guestRepository.findById(participantId).isPresent());
    }

    public void assertEligibleForUserOrGroup(UUID actorUserId, UUID targetParticipantId, UUID groupId) {
        if (actorUserId.equals(targetParticipantId)) {
            return;
        }
        if (groupId != null && groupMemberRepository.existsByGroupIdAndParticipantIdAndLeftAtIsNull(groupId, targetParticipantId)) {
            return;
        }
        Optional<Friendship> friendship = friendshipRepository.findBetween(actorUserId, targetParticipantId);
        if (friendship.isPresent() && friendship.get().getStatus() == FriendshipStatus.ACCEPTED) {
            return;
        }
        throw new SplitApiException(SplitErrorCode.INVALID_SPLIT_PARTICIPANT);
    }

    public record ParticipantInfo(UUID id, String displayName, boolean isGuest) {
    }
}
