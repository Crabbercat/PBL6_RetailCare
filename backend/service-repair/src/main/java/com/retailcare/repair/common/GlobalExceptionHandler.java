package com.retailcare.repair.common;

import com.fasterxml.jackson.databind.JsonMappingException;
import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.retailcare.repair.api.model.ErrorResult;
import com.retailcare.repair.api.model.ErrorResult.CodeEnum;
import jakarta.validation.ConstraintViolationException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingRequestHeaderException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

import java.util.List;
import java.util.Objects;

/**
 * Every error leaves the service as an {@link ErrorResult} (DetailedSpecification 5.4). The base class already maps
 * each Spring MVC exception to a status; this class only renders the body, and reports 400 as 422 VALIDATION_ERROR.
 */
@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler extends ResponseEntityExceptionHandler {

    private static final PropertyNamingStrategies.NamingBase SNAKE_CASE = new PropertyNamingStrategies.SnakeCaseStrategy();

    @ExceptionHandler(ConstraintViolationException.class)
    ResponseEntity<Object> handleConstraintViolation(ConstraintViolationException ex, WebRequest request) {
        return handleExceptionInternal(ex, null, new HttpHeaders(), HttpStatus.UNPROCESSABLE_ENTITY, request);
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<Object> handleUnexpected(Exception ex, WebRequest request) {
        log.error("Unexpected error", ex);
        return handleExceptionInternal(ex, null, new HttpHeaders(), HttpStatus.INTERNAL_SERVER_ERROR, request);
    }

    @Override
    protected ResponseEntity<Object> handleExceptionInternal(Exception ex, Object body, HttpHeaders headers,
                                                             HttpStatusCode status, WebRequest request) {
        HttpStatusCode effective = identityHeader(ex) != null ? HttpStatus.UNAUTHORIZED
                : status.value() == 400 ? HttpStatus.UNPROCESSABLE_ENTITY : status;
        return ResponseEntity.status(effective).headers(headers).body(toResult(ex, effective));
    }

    /** Name of the X-RetailCare-* header that is missing or not a number, i.e. the request bypassed the Gateway. */
    private static String identityHeader(Exception ex) {
        String name = switch (ex) {
            case MissingRequestHeaderException e -> e.getHeaderName();
            case MethodArgumentTypeMismatchException e -> e.getName();
            default -> null;
        };
        return name != null && Caller.HEADERS.contains(name) ? name : null;
    }

    private static ErrorResult toResult(Exception ex, HttpStatusCode status) {
        String identityHeader = identityHeader(ex);
        if (identityHeader != null) {
            return error(CodeEnum.UNAUTHORIZED).details(List.of(identityHeader));
        }
        return switch (ex) {
            case ApiException e -> e.result();
            // Field names as in the JSON body, e.g. items[0].variant_id
            case MethodArgumentNotValidException e -> error(CodeEnum.VALIDATION_ERROR)
                    .details(e.getFieldErrors().stream().map(FieldError::getField).map(SNAKE_CASE::translate).distinct().toList());
            // Unknown enum value or wrong type, e.g. "status": "REPAIRING"
            case HttpMessageNotReadableException e when e.getCause() instanceof JsonMappingException json -> error(CodeEnum.VALIDATION_ERROR)
                    .details(json.getPath().stream().map(JsonMappingException.Reference::getFieldName).filter(Objects::nonNull).toList());
            // Missing Idempotency-Key header, or a header / path / query value of the wrong type (e.g. repair_id=abc)
            case MissingRequestHeaderException e -> error(CodeEnum.VALIDATION_ERROR).details(List.of(e.getHeaderName()));
            case MethodArgumentTypeMismatchException e -> error(CodeEnum.VALIDATION_ERROR).details(List.of(e.getName()));
            default -> error(switch (status.value()) {
                case 403 -> CodeEnum.FORBIDDEN;
                case 404 -> CodeEnum.NOT_FOUND;
                case 409 -> CodeEnum.INVALID_TRANSITION;
                default -> status.is4xxClientError() ? CodeEnum.VALIDATION_ERROR : CodeEnum.INTERNAL_ERROR;
            });
        };
    }

    private static ErrorResult error(CodeEnum code) {
        String message = switch (code) {
            case UNAUTHORIZED -> "Thiếu hoặc sai danh tính người gọi";
            case FORBIDDEN -> "Không có quyền truy cập";
            case NOT_FOUND -> "Không tìm thấy tài nguyên";
            case INVALID_TRANSITION -> "Trạng thái hiện tại không cho phép thao tác này";
            case VALIDATION_ERROR, IDEMPOTENCY_KEY_MISMATCH -> "Dữ liệu không hợp lệ";
            case INTERNAL_ERROR, UPSTREAM_ERROR -> "Lỗi hệ thống";
        };
        return new ErrorResult(code, message).details(List.of());
    }
}
