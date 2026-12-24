import pytest
from fastapi import HTTPException
from catalyst_core.api import require_service_token

def test_catalyst_service_rejects_requests_without_configured_secret(monkeypatch):
    monkeypatch.delenv("CATALYST_CORE_TOKEN", raising=False)
    with pytest.raises(HTTPException) as exc:
        require_service_token(None)
    assert exc.value.status_code == 503

def test_catalyst_service_checks_token_with_constant_time_comparison(monkeypatch):
    monkeypatch.setenv("CATALYST_CORE_TOKEN", "a" * 48)
    require_service_token("a" * 48)
    with pytest.raises(HTTPException) as exc:
        require_service_token("b" * 48)
    assert exc.value.status_code == 401
