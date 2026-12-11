from datetime import datetime, timedelta, timezone
import uuid

import jwt
from django.conf import settings
from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed

from .models import User


def _parse_expires_in(value: str) -> timedelta:
    """Convert JWT_EXPIRES_IN strings like '7d', '12h', '30m', '60s' to a timedelta."""
    raw = value.strip().lower()
    if raw.isdigit():
        return timedelta(seconds=int(raw))

    unit = raw[-1:]
    amount_str = raw[:-1]
    if not amount_str.isdigit():
        return timedelta(days=7)

    amount = int(amount_str)
    multipliers = {
        's': timedelta(seconds=amount),
        'm': timedelta(minutes=amount),
        'h': timedelta(hours=amount),
        'd': timedelta(days=amount),
    }
    return multipliers.get(unit, timedelta(days=7))


def sign_access_token(user: User) -> str:
    """Sign a JWT access token matching signAccessToken() in Express authController.ts."""
    now = datetime.now(timezone.utc)
    expires_delta = _parse_expires_in(settings.JWT_EXPIRES_IN)
    payload = {
        'sub': str(user.id),
        'email': user.email,
        'iat': now,
        'exp': now + expires_delta,
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm='HS256')


def _extract_bearer_token(request) -> str | None:
    auth_header = request.headers.get('Authorization', '')
    if not auth_header.startswith('Bearer '):
        return None
    token = auth_header[len('Bearer '):].strip()
    return token or None


def _decode_user_from_token(token: str) -> User:
    try:
        decoded = jwt.decode(token, settings.JWT_SECRET, algorithms=['HS256'])
    except jwt.PyJWTError as exc:
        raise AuthenticationFailed('Invalid or expired authentication token') from exc

    sub = decoded.get('sub')
    email = decoded.get('email')
    if not sub or not email:
        raise AuthenticationFailed('Invalid authentication token')

    try:
        user_uuid = uuid.UUID(str(sub))
    except ValueError as exc:
        raise AuthenticationFailed('Invalid authentication token') from exc

    user = User.objects.filter(id=user_uuid, is_active=True).first()
    if not user:
        raise AuthenticationFailed('Invalid authentication token')

    return user


class JWTAuthentication(BaseAuthentication):
    """
    DRF Authentication class mirroring Express requireAuth middleware.

    Returns None when no Bearer token is provided so DRF's permission classes
    (e.g. IsAuthenticated) decide whether authentication is required.
    """

    def authenticate(self, request):
        token = _extract_bearer_token(request)
        if not token:
            return None

        user = _decode_user_from_token(token)
        return (user, token)

    def authenticate_header(self, request) -> str:
        return 'Bearer'


class OptionalJWTAuthentication(BaseAuthentication):
    """Mirrors Express optionalAuth middleware (silently ignores invalid tokens)."""

    def authenticate(self, request):
        token = _extract_bearer_token(request)
        if not token:
            return None

        try:
            user = _decode_user_from_token(token)
            return (user, token)
        except AuthenticationFailed:
            return None
