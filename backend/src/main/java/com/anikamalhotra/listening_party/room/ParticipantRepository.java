package com.anikamalhotra.listening_party.room;

import java.util.List;
import java.util.Optional;
import org.springframework.data.mongodb.repository.MongoRepository;

public interface ParticipantRepository extends MongoRepository<Participant, String> {
    List<Participant> findByRoomId(String roomId);
    Optional<Participant> findByRoomIdAndSpotifyUserId(String roomId, String spotifyUserId);
    long countByRoomIdAndRole(String roomId, Role role);
    void deleteByRoomId(String roomId);
}
