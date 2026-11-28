class ServiceError(Exception):
    """Ошибка бизнес-логики, которую роут превращает в HTTP-ответ."""

    status_code = 400

    def __init__(self, detail: str):
        super().__init__(detail)
        self.detail = detail


class NotFoundError(ServiceError):
    status_code = 404


class ConflictError(ServiceError):
    status_code = 409


class ValidationError(ServiceError):
    status_code = 422


class UnsupportedFormatError(ServiceError):
    status_code = 415


class PayloadTooLargeError(ServiceError):
    status_code = 413
