import logging

from rest_framework import status
from rest_framework.exceptions import (
    AuthenticationFailed,
    NotAuthenticated,
    PermissionDenied,
    ValidationError,
)
from rest_framework.response import Response
from rest_framework.views import exception_handler

logger = logging.getLogger(__name__)


class AppError(Exception):
    """
    Application error matching AppError in backend/src/middleware/errorHandler.ts.

    Raise this anywhere in views/auth/services and DRF's custom_exception_handler
    will format it as `{ "error": { "code", "message", "details"? } }`.
    """

    def __init__(self, status_code: int, code: str, message: str, details=None):
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details


def custom_exception_handler(exc, context):
    """Global DRF exception handler mirroring Express errorHandler middleware."""
    if isinstance(exc, AppError):
        payload = {
            'code': exc.code,
            'message': exc.message,
        }
        if exc.details is not None:
            payload['details'] = exc.details
        return Response({'error': payload}, status=exc.status_code)

    response = exception_handler(exc, context)

    if isinstance(exc, ValidationError):
        return Response(
            {
                'error': {
                    'code': 'VALIDATION_ERROR',
                    'message': 'Request validation failed',
                    'details': response.data if response is not None else str(exc),
                }
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    if isinstance(exc, NotAuthenticated):
        return Response(
            {
                'error': {
                    'code': 'UNAUTHORIZED',
                    'message': 'Authentication token is required',
                }
            },
            status=status.HTTP_401_UNAUTHORIZED,
        )

    if isinstance(exc, AuthenticationFailed):
        return Response(
            {
                'error': {
                    'code': 'INVALID_TOKEN',
                    'message': str(exc.detail) or 'Invalid or expired authentication token',
                }
            },
            status=status.HTTP_401_UNAUTHORIZED,
        )

    if isinstance(exc, PermissionDenied):
        return Response(
            {
                'error': {
                    'code': 'FORBIDDEN',
                    'message': str(exc.detail) or 'Permission denied',
                }
            },
            status=status.HTTP_403_FORBIDDEN,
        )

    if response is not None:
        detail = response.data.get('detail') if isinstance(response.data, dict) else response.data
        code = getattr(exc, 'default_code', 'API_ERROR')
        return Response(
            {
                'error': {
                    'code': str(code).upper(),
                    'message': str(detail) if detail else 'Request failed',
                }
            },
            status=response.status_code,
        )

    logger.exception('[API Error] Unhandled exception', exc_info=exc)
    return Response(
        {
            'error': {
                'code': 'INTERNAL_SERVER_ERROR',
                'message': str(exc) or 'Unexpected server error',
            }
        },
        status=status.HTTP_500_INTERNAL_SERVER_ERROR,
    )
