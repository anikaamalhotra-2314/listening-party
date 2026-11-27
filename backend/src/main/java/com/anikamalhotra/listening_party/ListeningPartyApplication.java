package com.anikamalhotra.listening_party;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class ListeningPartyApplication {

	public static void main(String[] args) {
		SpringApplication.run(ListeningPartyApplication.class, args);
	}

}
