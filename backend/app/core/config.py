import os
from pydantic_settings import BaseSettings
from pydantic import ConfigDict


class Settings(BaseSettings):
    model_config = ConfigDict(extra="ignore", env_file=".env")

    PROJECT_NAME: str = "Omshiv CRM Backend"
    ENVIRONMENT: str = os.environ.get("ENVIRONMENT", "development")
    DATABASE_URL: str = os.environ.get(
        "DATABASE_URL",
        "sqlite+aiosqlite:///./omshiv_dev.db",
    )
    REDIS_URL: str = os.environ.get("REDIS_URL", "redis://localhost:6379/0")
    SECRET_KEY: str = os.environ.get(
        "SECRET_KEY", "omshiv-crm-insecure-dev-secret-key-32b"
    )
    SQL_ECHO: bool = False

    # Auth & Security
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440  # 24 hours
    OTP_EXPIRE_SECONDS: int = 300  # 5 minutes
    OTP_MAX_ATTEMPTS: int = 3

    # Notification Gateways (Direct Meta WhatsApp Cloud API)
    WHATSAPP_CLOUD_API_VERSION: str = os.environ.get("WHATSAPP_CLOUD_API_VERSION", "v21.0")
    WHATSAPP_CLOUD_TOKEN: str = os.environ.get("WHATSAPP_CLOUD_TOKEN", "")
    WHATSAPP_PHONE_NUMBER_ID: str = os.environ.get("WHATSAPP_PHONE_NUMBER_ID", "")
    WHATSAPP_WABA_ID: str = os.environ.get("WHATSAPP_WABA_ID", "")
    WHATSAPP_APP_SECRET: str = os.environ.get("WHATSAPP_APP_SECRET", "")
    WHATSAPP_OTP_TEMPLATE: str = os.environ.get("WHATSAPP_OTP_TEMPLATE", "auth_otp")
    WHATSAPP_API_TIMEOUT_SECONDS: float = float(os.environ.get("WHATSAPP_API_TIMEOUT_SECONDS", "10.0"))
    WHATSAPP_LIVE_TEST_NUMBERS: str = os.environ.get("WHATSAPP_LIVE_TEST_NUMBERS", "")
    # Explicit approval gate for automated Follow-Up nurturing WhatsApp dispatches (keep false until approved)
    FOLLOWUP_LIVE_WHATSAPP_SEND_ENABLED: bool = (
        os.environ.get("FOLLOWUP_LIVE_WHATSAPP_SEND_ENABLED", "false").lower() in ("true", "1", "yes")
    )
    # Deprecated legacy fields kept empty for backward compatibility
    DOUBLETICK_API_KEY: str = os.environ.get("DOUBLETICK_API_KEY", "")
    DOUBLETICK_API_URL: str = os.environ.get("DOUBLETICK_API_URL", "")
    FAST2SMS_API_KEY: str = os.environ.get("FAST2SMS_API_KEY", "")
    MSG91_AUTH_KEY: str = os.environ.get("MSG91_AUTH_KEY", "")
    # Strictly demo-only fixed test OTP (NEVER enabled on live production domains)
    DEMO_TEST_OTP_ENABLED: bool = os.environ.get("DEMO_TEST_OTP_ENABLED", "false").lower() in ("true", "1", "yes")
    DEMO_TEST_OTP_NUMBERS: str = os.environ.get("DEMO_TEST_OTP_NUMBERS", "")
    DEMO_TEST_OTP_CODE: str = os.environ.get("DEMO_TEST_OTP_CODE", "123456")
    META_VERIFY_TOKEN: str = os.environ.get("META_VERIFY_TOKEN", "omshiv_meta_secret_token")
    META_PAGE_ACCESS_TOKEN: str = os.environ.get("META_PAGE_ACCESS_TOKEN", "")
    ENABLE_BACKGROUND_SCHEDULER: bool = True

    # Social OAuth (Website Member Login)
    GOOGLE_CLIENT_ID: str = os.environ.get("GOOGLE_CLIENT_ID", "")
    GOOGLE_CLIENT_SECRET: str = os.environ.get("GOOGLE_CLIENT_SECRET", "")
    FACEBOOK_APP_ID: str = os.environ.get("FACEBOOK_APP_ID", "")
    FACEBOOK_APP_SECRET: str = os.environ.get("FACEBOOK_APP_SECRET", "")
    PUBLIC_WEBSITE_URL: str = os.environ.get("PUBLIC_WEBSITE_URL", "http://localhost:3000")

    # AI / LLM Blog Generation
    OPENAI_API_KEY: str = os.environ.get("OPENAI_API_KEY", "")
    OPENAI_MODEL: str = os.environ.get("OPENAI_MODEL", "gpt-5-mini")
    OPENAI_BASE_URL: str = os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1")

    # Cloudflare R2 Object Storage
    R2_ENDPOINT_URL: str = os.environ.get("R2_ENDPOINT_URL", "")
    R2_ACCESS_KEY_ID: str = os.environ.get("R2_ACCESS_KEY_ID", "")
    R2_SECRET_ACCESS_KEY: str = os.environ.get("R2_SECRET_ACCESS_KEY", "")
    R2_BUCKET_NAME: str = os.environ.get("R2_BUCKET_NAME", "")
    R2_PUBLIC_URL: str = os.environ.get("R2_PUBLIC_URL", "")

    # Google Maps / Places / Geocoding API
    GOOGLE_MAPS_API_KEY: str = os.environ.get("GOOGLE_MAPS_API_KEY", "")

    # Voice Calling Engine Switch (Choose one: sarvam | dograh | omnidim)
    VOICE_CALL_ENGINE: str = os.environ.get("VOICE_CALL_ENGINE", "sarvam")

    # Isolated OmniDimension AI Voice Calling Service (https://omnidim.io)
    OMNIDIM_API_BASE_URL: str = os.environ.get("OMNIDIM_API_BASE_URL", "https://backend.omnidim.io/api/v1")
    OMNIDIM_API_KEY: str = os.environ.get("OMNIDIM_API_KEY", "")
    OMNIDIM_AGENT_ID: str = os.environ.get("OMNIDIM_AGENT_ID", "297956")
    OMNIDIM_OUTBOUND_AGENT_ID: str = os.environ.get("OMNIDIM_OUTBOUND_AGENT_ID", "")
    OMNIDIM_FROM_NUMBER_ID: str = os.environ.get("OMNIDIM_FROM_NUMBER_ID", "")
    OMNIDIM_EXOTEL_WS_URL: str = os.environ.get("OMNIDIM_EXOTEL_WS_URL", "wss://live.omnidim.io/media_exotel_community")
    OMNIDIM_WEBHOOK_SECRET: str = os.environ.get("OMNIDIM_WEBHOOK_SECRET", "")

    # Isolated Dograh AI Voice Calling Service (https://app.dograh.com)
    DOGRAH_API_BASE_URL: str = os.environ.get("DOGRAH_API_BASE_URL", "https://api.dograh.com")
    DOGRAH_API_KEY: str = os.environ.get("DOGRAH_API_KEY", "")
    DOGRAH_WORKFLOW_ID: str = os.environ.get("DOGRAH_WORKFLOW_ID", "17071")
    DOGRAH_AGENT_UUID: str = os.environ.get("DOGRAH_AGENT_UUID", "")
    DOGRAH_TRIGGER_UUID: str = os.environ.get("DOGRAH_TRIGGER_UUID", "")
    DOGRAH_TRIGGER_MODE: str = os.environ.get("DOGRAH_TRIGGER_MODE", "live")
    DOGRAH_WEBHOOK_SECRET: str = os.environ.get("DOGRAH_WEBHOOK_SECRET", "")

    # Sarvam AI Voice Calling Service (Supports: full_sarvam | hybrid_low_cost | hybrid_best_balance)
    VOICE_AI_PROFILE: str = os.environ.get("VOICE_AI_PROFILE", "full_sarvam")
    VOICE_STT_PROVIDER: str = os.environ.get("VOICE_STT_PROVIDER", "")
    VOICE_LLM_PROVIDER: str = os.environ.get("VOICE_LLM_PROVIDER", "")
    VOICE_TTS_PROVIDER: str = os.environ.get("VOICE_TTS_PROVIDER", "")
    GROQ_API_KEY: str = os.environ.get("GROQ_API_KEY", "")
    GROQ_STT_MODEL: str = os.environ.get("GROQ_STT_MODEL", "whisper-large-v3-turbo")
    EDGE_TTS_VOICE: str = os.environ.get("EDGE_TTS_VOICE", "hi-IN-SwaraNeural")
    EDGE_TTS_RATE: str = os.environ.get("EDGE_TTS_RATE", "+18%")
    SARVAM_API_KEY: str = os.environ.get("SARVAM_API_KEY", "")
    SARVAM_API_BASE_URL: str = os.environ.get("SARVAM_API_BASE_URL", "https://api.sarvam.ai")
    SARVAM_STT_MODEL: str = os.environ.get("SARVAM_STT_MODEL", "saaras:v4")
    SARVAM_TTS_MODEL: str = os.environ.get("SARVAM_TTS_MODEL", "bulbul:v4-flash")
    SARVAM_TTS_SPEAKER: str = os.environ.get("SARVAM_TTS_SPEAKER", "simran_en_customer")
    SARVAM_LLM_MODEL: str = os.environ.get("SARVAM_LLM_MODEL", "sarvam-105b-conversations")
    SARVAM_LANGUAGE_CODE: str = os.environ.get("SARVAM_LANGUAGE_CODE", "hi-IN")
    VOICE_TELEPHONY_PROVIDER: str = os.environ.get("VOICE_TELEPHONY_PROVIDER", "exotel")
    VOICE_WEBHOOK_SECRET: str = os.environ.get("VOICE_WEBHOOK_SECRET", "")
    VOICE_PUBLIC_WS_BASE_URL: str = os.environ.get("VOICE_PUBLIC_WS_BASE_URL", "")

    # Exotel / Twilio Telephony Credentials
    EXOTEL_SUBDOMAIN: str = os.environ.get("EXOTEL_SUBDOMAIN", "api.exotel.com")
    EXOTEL_API_KEY: str = os.environ.get("EXOTEL_API_KEY", "")
    EXOTEL_API_TOKEN: str = os.environ.get("EXOTEL_API_TOKEN", "")
    EXOTEL_ACCOUNT_SID: str = os.environ.get("EXOTEL_ACCOUNT_SID", "")
    EXOTEL_CALLER_ID: str = os.environ.get("EXOTEL_CALLER_ID", "")
    EXOTEL_FLOW_NUMBER: str = os.environ.get("EXOTEL_FLOW_NUMBER", "")
    EXOTEL_STATUS_CALLBACK_URL: str = os.environ.get("EXOTEL_STATUS_CALLBACK_URL", "")
    TWILIO_ACCOUNT_SID: str = os.environ.get("TWILIO_ACCOUNT_SID", "")
    TWILIO_AUTH_TOKEN: str = os.environ.get("TWILIO_AUTH_TOKEN", "")
    TWILIO_PHONE_NUMBER: str = os.environ.get("TWILIO_PHONE_NUMBER", "")

    # Firebase Cloud Messaging (HTTP v1 Staff Push Notifications)
    FIREBASE_PROJECT_ID: str = os.environ.get("FIREBASE_PROJECT_ID", "propira-c11ef")
    FIREBASE_SERVICE_ACCOUNT_PATH: str = os.environ.get("FIREBASE_SERVICE_ACCOUNT_PATH", "")
    FIREBASE_SERVICE_ACCOUNT_JSON: str = os.environ.get("FIREBASE_SERVICE_ACCOUNT_JSON", "")


settings = Settings()
