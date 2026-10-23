package com.example.test_db.exception;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

import jakarta.validation.ConstraintViolationException;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class ApiExceptionHandler {
	@ExceptionHandler(ResourceNotFoundException.class)
	public ResponseEntity<Map<String, Object>> handleNotFound(ResourceNotFoundException exception) {
		return response(HttpStatus.NOT_FOUND, exception.getMessage());
	}

	@ExceptionHandler({ResourceConflictException.class, DataIntegrityViolationException.class})
	public ResponseEntity<Map<String, Object>> handleConflict(Exception exception) {
		var message = exception instanceof ResourceConflictException
				? exception.getMessage()
				: "The request conflicts with existing data";
		return response(HttpStatus.CONFLICT, message);
	}

	@ExceptionHandler({
			InvalidRequestException.class,
			MethodArgumentNotValidException.class,
			ConstraintViolationException.class,
			HttpMessageNotReadableException.class
	})
	public ResponseEntity<Map<String, Object>> handleBadRequest(Exception exception) {
		var message = exception.getMessage();
		if (exception instanceof MethodArgumentNotValidException validationException
				&& !validationException.getBindingResult().getFieldErrors().isEmpty()) {
			var fieldError = validationException.getBindingResult().getFieldErrors().get(0);
			message = fieldError.getField() + ": " + fieldError.getDefaultMessage();
		}
		return response(HttpStatus.BAD_REQUEST, message);
	}

	private ResponseEntity<Map<String, Object>> response(HttpStatus status, String message) {
		var body = new LinkedHashMap<String, Object>();
		body.put("timestamp", LocalDateTime.now());
		body.put("status", status.value());
		body.put("error", status.getReasonPhrase());
		body.put("message", message);
		return ResponseEntity.status(status).body(body);
	}
}
