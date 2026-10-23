package com.example.test_db.exception;

public class ResourceConflictException extends RuntimeException {
	public ResourceConflictException(String message) {
		super(message);
	}
}
