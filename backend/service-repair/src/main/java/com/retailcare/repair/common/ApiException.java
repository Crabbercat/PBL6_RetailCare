package com.retailcare.repair.common;

import com.retailcare.repair.api.model.ErrorResult;
import com.retailcare.repair.api.model.ErrorResult.CodeEnum;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.ErrorResponseException;

import java.util.List;

/**
 * Business error of DetailedSpecification 5.4. Spring handles it as any {@link ErrorResponseException}, and
 * {@link GlobalExceptionHandler} turns it into an {@link ErrorResult}.
 */
public class ApiException extends ErrorResponseException {

    private final transient ErrorResult result;

    private ApiException(HttpStatus status, CodeEnum code, String message, List<String> details) {
        super(status, ProblemDetail.forStatusAndDetail(status, message), null);
        this.result = new ErrorResult(code, message).details(details);
    }

    public ErrorResult result() {
        return result;
    }

    public static ApiException validation(String message, String... fields) {
        return new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, CodeEnum.VALIDATION_ERROR, message, List.of(fields));
    }

    public static ApiException idempotencyKeyMismatch() {
        return new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, CodeEnum.IDEMPOTENCY_KEY_MISMATCH,
                "Idempotency-Key đã được dùng cho một request khác", List.of("idempotency_key"));
    }

    public static ApiException notFound(String message) {
        return new ApiException(HttpStatus.NOT_FOUND, CodeEnum.NOT_FOUND, message, List.of());
    }

    public static ApiException forbidden(String message) {
        return new ApiException(HttpStatus.FORBIDDEN, CodeEnum.FORBIDDEN, message, List.of());
    }

    public static ApiException invalidTransition(Object from, Object to) {
        return new ApiException(HttpStatus.CONFLICT, CodeEnum.INVALID_TRANSITION,
                "Không thể chuyển từ %s sang %s".formatted(from, to), List.of());
    }
}
