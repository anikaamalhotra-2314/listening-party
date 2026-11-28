package com.anikamalhotra.listening_party.sync;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;
import org.springframework.web.socket.server.support.HttpSessionHandshakeInterceptor;

// STOMP over WebSocket. The browser connects once to /ws, then:
//   - sends to   /app/rooms/{id}/control  (host only); chat is sent over HTTP (ChatController)
//   - listens on /topic/rooms/{id}/sync, /chat, /status, and /questions (host only)
@Configuration
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {
    private final String frontendUrl;
    private final RoomAccessInterceptor roomAccessInterceptor;

    public WebSocketConfig(@Value("${app.frontend-url}") String frontendUrl,
                           RoomAccessInterceptor roomAccessInterceptor) {
        this.frontendUrl = frontendUrl;
        this.roomAccessInterceptor = roomAccessInterceptor;
    }

    // Every frame from a browser passes through this check first (see RoomAccessInterceptor)
    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(roomAccessInterceptor);
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        registry.addEndpoint("/ws")
                .setAllowedOrigins(frontendUrl)
                // Copies the HTTP session (where login saved the SpotifyUser) into the
                // WebSocket session, so message handlers know who sent each message.
                .addInterceptors(new HttpSessionHandshakeInterceptor());
    }

    @Override
    public void configureMessageBroker(MessageBrokerRegistry registry) {
        registry.enableSimpleBroker("/topic");               // server → clients
        registry.setApplicationDestinationPrefixes("/app");  // clients → @MessageMapping methods
    }
}
