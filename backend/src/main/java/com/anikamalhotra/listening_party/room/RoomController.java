package com.anikamalhotra.listening_party.room;

import com.anikamalhotra.listening_party.auth.SpotifyUser;
import com.anikamalhotra.listening_party.room.dto.CreateRoomRequest;
import com.anikamalhotra.listening_party.room.dto.CreateRoomResponse;
import com.anikamalhotra.listening_party.room.dto.EndRoomRequest;
import com.anikamalhotra.listening_party.room.dto.RoomPreview;
import com.anikamalhotra.listening_party.room.dto.TracklistVisibilityRequest;
import com.anikamalhotra.listening_party.room.dto.RoomDetails;
import com.anikamalhotra.listening_party.sync.RoomLifecycleService;
import jakarta.servlet.http.HttpSession;
import java.time.Duration;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/rooms")
public class RoomController {
    private final RoomService roomService;
    private final RoomLifecycleService lifecycle;

    public RoomController(RoomService roomService, RoomLifecycleService lifecycle) {
        this.roomService = roomService;
        this.lifecycle = lifecycle;
    }

    // Both of these use whoever is logged in on this browser (401 if nobody is),
    // so the host and each listener are tied to their own Spotify account.
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public CreateRoomResponse create(@RequestBody CreateRoomRequest request, HttpSession session) {
        return roomService.createRoom(SpotifyUser.require(session), request);
    }

    @PostMapping("/{id}/join")
    public Participant join(@PathVariable String id, HttpSession session) {
        return roomService.joinRoom(id, SpotifyUser.require(session));
    }

    @GetMapping("/{id}")
    public RoomDetails get(@PathVariable String id, HttpSession session) {
        return roomService.getRoom(id, SpotifyUser.require(session));
    }

    // The invite page: what the party is, before you join. Works logged out too.
    @GetMapping("/{id}/preview")
    public RoomPreview preview(@PathVariable String id, HttpSession session) {
        return roomService.getPreview(id, (SpotifyUser) session.getAttribute(SpotifyUser.SESSION_KEY));
    }

    // The room's cover picture. It never changes after the room is created, so browsers can keep it.
    @GetMapping("/{id}/cover")
    public ResponseEntity<byte[]> cover(@PathVariable String id) {
        Room room = roomService.getRoomWithCover(id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(room.getCoverImageType()))
                .cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePrivate())
                .body(room.getCoverImage());
    }

    // Host replaces the setlist (adding, removing or reordering songs mid-party)
    @PutMapping("/{id}/tracks")
    public List<Track> updateTracks(@PathVariable String id, @RequestBody List<Track> tracks, HttpSession session) {
        return roomService.updateTracks(id, SpotifyUser.require(session), tracks).getTracks();
    }

    // Host opens the room at showtime: everyone in the waiting room comes in, even before any music
    @PostMapping("/{id}/open")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void open(@PathVariable String id, HttpSession session) {
        roomService.openRoom(id, SpotifyUser.require(session));
        lifecycle.announceStatus(id);
    }

    // Host hides or shows the tracklist to listeners
    @PutMapping("/{id}/tracklist-hidden")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void setTracklistHidden(@PathVariable String id, @RequestBody TracklistVisibilityRequest req,
                                   HttpSession session) {
        roomService.setTracklistHidden(id, SpotifyUser.require(session), req.hidden());
    }

    // Host ends the party: playback stops and everyone sees "party's over"
    @PostMapping("/{id}/end")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void end(@PathVariable String id, @RequestBody(required = false) EndRoomRequest req,
                    HttpSession session) {
        roomService.requireHost(id, SpotifyUser.require(session));
        if (req != null) roomService.setClosingNote(id, req.note());
        lifecycle.endRoom(id);
    }
}
