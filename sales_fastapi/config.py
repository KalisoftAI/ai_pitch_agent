from functools import lru_cache

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def _clean_env_value(value: str) -> str:
    return "".join((value or "").split())


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    PROJECT_NAME: str = "Kalisoft AI Sales Pipeline"
    VERSION: str = "1.0.0"
    ENV: str = "development"

    # --- Google Cloud / GCS ---
    GOOGLE_CLOUD_PROJECT: str = Field(default="", alias="GOOGLE_CLOUD_PROJECT")
    GCS_BUCKET_CONTACTS: str = Field(default="kalisoftai-datahub", alias="GCS_BUCKET_CONTACTS")
    GCS_PATH_CONTACTS: str = Field(default="all-sales-contacts-data", alias="GCS_PATH_CONTACTS")
    GCS_BUCKET_CRM: str = Field(default="sales-crm", alias="GCS_BUCKET_CRM")
    GCS_PATH_SALES_APP_DATA: str = Field(
        default="kalika_enterprises/sales-metadata/sales-app-data/",
        alias="GCS_PATH_SALES_APP_DATA",
    )
    GCS_SIGNING_SERVICE_ACCOUNT: str = Field(default="", alias="GCS_SIGNING_SERVICE_ACCOUNT")
    OLLAMA_BASE_URL: str = Field(default="http://127.0.0.1:11434", alias="OLLAMA_BASE_URL")
    GCS_BUCKET_MEDIA: str = Field(default="kalika_enterprises", alias="GCS_BUCKET_MEDIA")
    GCS_PATH_VISITS: str = Field(default="sales-app/visits/", alias="GCS_PATH_VISITS")
    # Instore mail extraction: mailbox -> insights JSON -> GCS snapshot.
    GCS_BUCKET_MAIL: str = Field(default="kalika_enterprises", alias="GCS_BUCKET_MAIL")
    GCS_PATH_INSTORE_MAILS: str = Field(
        default="sales-app/instore_mails/", alias="GCS_PATH_INSTORE_MAILS"
    )
    INSTORE_MAIL_CACHE_PATH: str = Field(
        default="gcs_data/instore_mails.json", alias="INSTORE_MAIL_CACHE_PATH"
    )
    INSTORE_MAIL_SYNC_LIMIT: int = Field(default=50, alias="INSTORE_MAIL_SYNC_LIMIT")
    # --- IMAP incremental sync -> gs://kalika_enterprises/Kalika_gmail_data/ ---
    GCS_PATH_GMAIL: str = Field(default="Kalika_gmail_data/", alias="GCS_PATH_GMAIL")
    MAIL_SYNC_BATCH: int = Field(default=25, alias="MAIL_SYNC_BATCH")  # clamped 20..50
    MAIL_RETENTION_RAW_DAYS: int = Field(default=180, alias="MAIL_RETENTION_RAW_DAYS")
    MAIL_RETENTION_PROCESSED_DAYS: int = Field(default=365, alias="MAIL_RETENTION_PROCESSED_DAYS")
    MAIL_RETENTION_ATTACHMENTS_DAYS: int = Field(
        default=90, alias="MAIL_RETENTION_ATTACHMENTS_DAYS"
    )
    MAIL_RETENTION_LOGS_DAYS: int = Field(default=365, alias="MAIL_RETENTION_LOGS_DAYS")
    # --- Gmail incremental history sync (kalikaenterprises@gmail.com drilldown) ---
    GMAIL_SYNC_TARGET_EMAIL: str = Field(
        default="kalikaenterprises@gmail.com", alias="GMAIL_SYNC_TARGET_EMAIL"
    )
    GMAIL_SYNC_LOOKBACK_DAYS: int = Field(default=7, alias="GMAIL_SYNC_LOOKBACK_DAYS")
    GMAIL_SYNC_BATCH: int = Field(default=25, alias="GMAIL_SYNC_BATCH")
    GMAIL_ATTACHMENT_MAX_BYTES: int = Field(default=25_000_000, alias="GMAIL_ATTACHMENT_MAX_BYTES")
    # --- Cheap GCS media inventory (metadata only; signed URLs on demand) ---
    GCS_MEDIA_INVENTORY_LIMIT: int = Field(default=500, alias="GCS_MEDIA_INVENTORY_LIMIT")
    # --- GCS-backed UI assets (non-breaking dashboard enhancement) ---
    UI_ASSETS_ENABLED: bool = Field(default=True, alias="UI_ASSETS_ENABLED")
    UI_ASSETS_PROMPT_TAG: str = Field(default="ui-assets-from-gcs-v2", alias="UI_ASSETS_PROMPT_TAG")
    UI_ASSETS_PROMPT_TEXT: str = Field(
        default=(
            "Use only UI assets under gs://sales-crm/assets/UI and the vendored update kit. Inspect the "
            "daily-rate JSON, dashboard JSON, palette, docs and HTML references before editing UI. Keep "
            "the existing React layout and mobile behavior intact, gate with ui_assets_enabled, show "
            "ui_assets_prompt_tag, label sample values as samples, and flag the BOPP unit discrepancy. "
            "Never hardcode public GCS URLs, replace the ai-film-studio renderer template, or remove "
            "existing dashboard sections."
        ),
        alias="UI_ASSETS_PROMPT_TEXT",
    )
    UI_ASSETS_KIT_PATH: str = Field(
        default="sales-crm/assets/UI/update-kit", alias="UI_ASSETS_KIT_PATH"
    )
    UI_ASSETS_GCS_BUCKET: str = Field(default="sales-crm", alias="UI_ASSETS_GCS_BUCKET")
    UI_ASSETS_GCS_PREFIX: str = Field(default="assets/UI/", alias="UI_ASSETS_GCS_PREFIX")
    UI_ASSETS_JSON_MAX_BYTES: int = Field(default=1_000_000, alias="UI_ASSETS_JSON_MAX_BYTES")
    KNOWLEDGE_GRAPH_GCS_PREFIX: str = Field(
        default="sales-app/knowledge_graph/", alias="KNOWLEDGE_GRAPH_GCS_PREFIX"
    )
    KNOWLEDGE_GRAPH_CHAT_ENABLED: bool = Field(default=False, alias="KNOWLEDGE_GRAPH_CHAT_ENABLED")
    KNOWLEDGE_GRAPH_REFRESH_DAYS: int = Field(default=7, alias="KNOWLEDGE_GRAPH_REFRESH_DAYS")

    # --- Database ---
    # If DATABASE_URL is set it wins. Otherwise the app builds a Postgres URL
    # from the parts below, and falls back to local SQLite if nothing is set.
    DATABASE_URL: str = Field(default="", alias="DATABASE_URL")
    POSTGRES_HOST: str = Field(default="", alias="POSTGRES_HOST")
    POSTGRES_PORT: int = Field(default=5432, alias="POSTGRES_PORT")
    POSTGRES_DB: str = Field(default="sales_pipeline", alias="POSTGRES_DB")
    POSTGRES_USER: str = Field(default="postgres", alias="POSTGRES_USER")
    POSTGRES_PASSWORD: str = Field(default="", alias="POSTGRES_PASSWORD")
    CLOUD_SQL_CONNECTION_NAME: str = Field(default="", alias="CLOUD_SQL_CONNECTION_NAME")
    SQLITE_PATH: str = Field(default="sales_pipeline.db", alias="SQLITE_PATH")

    # --- Redis ---
    REDIS_URL: str = Field(default="", alias="REDIS_URL")
    REDIS_HOST: str = Field(default="localhost", alias="REDIS_HOST")
    REDIS_PORT: int = Field(default=6379, alias="REDIS_PORT")
    REDIS_DB: int = Field(default=0, alias="REDIS_DB")

    # --- Google Sign-In / OAuth ---
    GOOGLE_CLIENT_ID: str = Field(default="", alias="GOOGLE_CLIENT_ID")
    GOOGLE_CLIENT_SECRET: str = Field(default="", alias="GOOGLE_CLIENT_SECRET")
    GOOGLE_ALLOWED_DOMAINS: str = Field(default="", alias="GOOGLE_ALLOWED_DOMAINS")
    # Strict sign-in allowlist. When set, ONLY these emails may sign in with
    # Google (domain check is skipped). Comma-separated.
    GOOGLE_ALLOWED_EMAILS: str = Field(
        default="ai.solutions@kalisoftiai.in,ai.solutions@kalisoftai.in,kalikaenterprises@gmail.com",
        alias="GOOGLE_ALLOWED_EMAILS",
    )
    # Authorized redirect URI for the Google sign-in flow (GIS). The Gmail
    # mailbox OAuth callback stays in GOOGLE_OAUTH_REDIRECT_URI.
    GOOGLE_REDIRECT_URI: str = Field(default="", alias="GOOGLE_REDIRECT_URI")
    GMAIL_OAUTH_ENABLED: bool = Field(default=True, alias="GMAIL_OAUTH_ENABLED")
    GOOGLE_OAUTH_REDIRECT_URI: str = Field(default="", alias="GOOGLE_OAUTH_REDIRECT_URI")
    FRONTEND_URL: str = Field(default="http://localhost:5173", alias="FRONTEND_URL")
    AUTH_DEV_MODE: bool = Field(default=False, alias="AUTH_DEV_MODE")
    # When dev mode is enabled, restrict it to these emails (comma-separated).
    AUTH_DEV_ALLOWED_EMAILS: str = Field(default="", alias="AUTH_DEV_ALLOWED_EMAILS")

    # --- SMTP / IMAP ---
    SMTP_HOST: str = Field(default="", alias="SMTP_HOST")
    SMTP_PORT: int = Field(default=587, alias="SMTP_PORT")
    SMTP_USER: str = Field(default="", alias="SMTP_USER")
    SMTP_PASSWORD: str = Field(default="", alias="SMTP_PASSWORD")
    IMAP_HOST: str = Field(default="", alias="IMAP_HOST")
    IMAP_PORT: int = Field(default=993, alias="IMAP_PORT")
    IMAP_USER: str = Field(default="", alias="IMAP_USER")
    GMAIL_ADDRESS: str = Field(default="", alias="GMAIL_ADDRESS")
    GMAIL_APP_PASSWORD: str = Field(default="", alias="GMAIL_APP_PASSWORD")
    GMAIL_ADDRESS_KALISOFTAI: str = Field(default="", alias="GMAIL_ADDRESS_KALISOFTAI")
    GMAIL_APP_PASSWORD_KALISOFTAI: str = Field(default="", alias="GMAIL_APP_PASSWORD_KALISOFTAI")
    GMAIL_ADDRESS_KALIKA: str = Field(default="", alias="GMAIL_ADDRESS_KALIKA")
    GMAIL_APP_PASSWORD_KALIKA: str = Field(default="", alias="GMAIL_APP_PASSWORD_KALIKA")
    GMAIL_ADDRESS_KALIKA2: str = Field(default="", alias="GMAIL_ADDRESS_KALIKA2")
    GMAIL_APP_PASSWORD_KALIKA2: str = Field(default="", alias="GMAIL_APP_PASSWORD_KALIKA2")

    # --- Sales Ops: Instor India incoming mail desk ---
    # Uses the kalika2 Gmail account by default; overrides are optional.
    SALES_OPS_INSTOR_MAILBOX: str = Field(
        default="", alias="SALES_OPS_INSTOR_MAILBOX"
    )  # blank -> GMAIL_ADDRESS_KALIKA2 / kalikaenterprises@gmail.com
    SALES_OPS_INSTOR_APP_PASSWORD: str = Field(
        default="", alias="SALES_OPS_INSTOR_APP_PASSWORD"
    )  # only needed when overriding the mailbox with a different account
    SALES_OPS_INSTOR_SENDERS: str = Field(
        default="instorindia.com", alias="SALES_OPS_INSTOR_SENDERS"
    )  # comma-separated sender emails or domains
    SALES_OPS_INSTOR_SYNC_LIMIT: int = Field(default=25, alias="SALES_OPS_INSTOR_SYNC_LIMIT")

    # --- AI ---
    GEMMA_MODEL: str = Field(default="gemma-4-27b-it", alias="GEMMA_MODEL")
    GEMINI_API_KEY: str = Field(default="", alias="GEMINI_API_KEY")

    # --- WhatsApp ---
    WHATSAPP_API_KEY: str = Field(default="", alias="WHATSAPP_API_KEY")
    WHATSAPP_PHONE_NUMBER_ID: str = Field(default="", alias="WHATSAPP_PHONE_NUMBER_ID")
    WHATSAPP_TRANSPORT: str = Field(default="auto", alias="WHATSAPP_TRANSPORT")
    WHATSAPP_DAILY_CAP: int = Field(default=49, alias="WHATSAPP_DAILY_CAP")
    WHATSAPP_MIN_DELAY_SEC: float = Field(default=8.0, alias="WHATSAPP_MIN_DELAY_SEC")
    WHATSAPP_MAX_DELAY_SEC: float = Field(default=20.0, alias="WHATSAPP_MAX_DELAY_SEC")
    WHATSAPP_GCS_CONTACTS_PATH: str = Field(
        default="Contacts-metadata/marketing_list_kalika-12-6.xlsx",
        alias="WHATSAPP_GCS_CONTACTS_PATH",
    )
    WHATSAPP_GCS_SAMPLES_PREFIX: str = Field(
        default="kalika_enterprises/sales-metadata/sample-whatsapp-msg/",
        alias="WHATSAPP_GCS_SAMPLES_PREFIX",
    )

    # --- WAHA (https://github.com/devlikeapro/waha) ---
    WAHA_API_URL: str = Field(default="", alias="WAHA_API_URL")
    WAHA_API_KEY: str = Field(default="", alias="WAHA_API_KEY")
    WAHA_SESSION: str = Field(default="default", alias="WAHA_SESSION")

    # --- Wechaty / Baileys gateway (WhatsApp/WeChat via Node service) ---
    WHATSAPP_ENABLED: bool = Field(default=False, alias="WHATSAPP_ENABLED")
    WECHATY_GATEWAY_URL: str = Field(default="http://localhost:8788", alias="WECHATY_GATEWAY_URL")
    WECHATY_GATEWAY_TOKEN: str = Field(default="", alias="WECHATY_GATEWAY_TOKEN")
    WECHATY_WEBHOOK_SECRET: str = Field(default="", alias="WECHATY_WEBHOOK_SECRET")
    WECHATY_TIMEOUT_SECONDS: int = Field(default=15, alias="WECHATY_TIMEOUT_SECONDS")

    # --- Baileys WhatsApp Web API (Node sidecar; see WHATSAPP_API_SPEC.md) ---
    # Internal container URL: the Baileys sidecar runs in the SAME Cloud Run
    # container on :3001 (see deploy/single-service/Dockerfile + entrypoint.sh).
    # 127.0.0.1 avoids IPv6 (::1) resolution differences on Linux containers.
    BAILEYS_API_URL: str = Field(default="http://127.0.0.1:3001", alias="BAILEYS_API_URL")
    BAILEYS_API_KEY: str = Field(default="", alias="BAILEYS_API_KEY")
    BAILEYS_TIMEOUT_SECONDS: int = Field(default=20, alias="BAILEYS_TIMEOUT_SECONDS")
    BAILEYS_WEBHOOK_SECRET: str = Field(default="", alias="BAILEYS_WEBHOOK_SECRET")

    # --- LinkedIn / Reddit / YouTube (Google-secured APIs) ---
    LINKEDIN_CLIENT_ID: str = Field(default="", alias="LINKEDIN_CLIENT_ID")
    LINKEDIN_CLIENT_SECRET: str = Field(default="", alias="LINKEDIN_CLIENT_SECRET")
    LINKEDIN_ACCESS_TOKEN: str = Field(default="", alias="LINKEDIN_ACCESS_TOKEN")
    REDDIT_CLIENT_ID: str = Field(default="", alias="REDDIT_CLIENT_ID")
    REDDIT_CLIENT_SECRET: str = Field(default="", alias="REDDIT_CLIENT_SECRET")
    YOUTUBE_API_KEY: str = Field(default="", alias="YOUTUBE_API_KEY")
    YOUTUBE_CHANNEL_ID: str = Field(default="", alias="YOUTUBE_CHANNEL_ID")
    INSTAGRAM_ACCESS_TOKEN: str = Field(default="", alias="INSTAGRAM_ACCESS_TOKEN")
    INSTAGRAM_ACCOUNT_ID: str = Field(default="", alias="INSTAGRAM_ACCOUNT_ID")

    # --- Outreach template CTA destinations (used for {{REVIEW_URL}} etc.) ---
    OUTREACH_REVIEW_URL: str = Field(
        default="mailto:kalikaenterprises@gmail.com?subject=Product%20review",
        alias="OUTREACH_REVIEW_URL",
    )
    OUTREACH_FEEDBACK_URL: str = Field(
        default="mailto:kalikaenterprises@gmail.com?subject=Customer%20feedback",
        alias="OUTREACH_FEEDBACK_URL",
    )
    OUTREACH_MEETING_URL: str = Field(
        default="mailto:kalikaenterprises@gmail.com?subject=Product%20enquiry",
        alias="OUTREACH_MEETING_URL",
    )
    OUTREACH_FORM_BASE_URL: str = Field(
        default="https://kalisoft-sales-19782268668.asia-south1.run.app",
        alias="OUTREACH_FORM_BASE_URL",
    )
    TRACKING_BASE_URL: str = Field(default="", alias="TRACKING_BASE_URL")

    # --- ERP report sync (ERP-V1/Reports -> Dispatch/Orders) ---
    ERP_REPORT_PREFIX: str = Field(default="ERP-V1/Reports/", alias="ERP_REPORT_PREFIX")
    ERP_RATE_PREFIX: str = Field(default="ERP-V1/Rates/", alias="ERP_RATE_PREFIX")
    ERP_RATE_AUTO_APPROVE: bool = Field(default=False, alias="ERP_RATE_AUTO_APPROVE")
    ERP_CACHE_PATH: str = Field(default="gcs_data", alias="ERP_CACHE_PATH")

    # --- Tally Sales Register sync (kalika_sales2026/ -> dashboard/field views) ---
    TALLY_BUCKET: str = Field(default="kalika_enterprises", alias="TALLY_BUCKET")
    TALLY_SALES_PREFIX: str = Field(default="kalika_sales2026/", alias="TALLY_SALES_PREFIX")
    TALLY_CACHE_PATH: str = Field(default="gcs_data", alias="TALLY_CACHE_PATH")
    TALLY_UPLOAD_DIR: str = Field(default="gcs_data/tally_uploads", alias="TALLY_UPLOAD_DIR")
    TALLY_MAX_UPLOAD_BYTES: int = Field(default=5_000_000, alias="TALLY_MAX_UPLOAD_BYTES")

    ADMIN_EMAILS: str = Field(
        default="ai.solutions@kalisoftai.in,ai.solutions@kalisoftiai.in,kalikaenterprises@gmail.com,kalika@kalika.local",
        alias="ADMIN_EMAILS",
    )

    # --- Deployment phases: preprod / stage / uat / prod ---
    DEPLOY_ENV: str = Field(default="preprod", alias="DEPLOY_ENV")
    UAT_ENABLED: bool = Field(default=True, alias="UAT_ENABLED")
    UAT_ENABLED_UNTIL: str = Field(
        default="2026-11-06", alias="UAT_ENABLED_UNTIL"
    )  # one-week UAT window
    HUMAN_REVIEW_REQUIRED: bool = Field(default=True, alias="HUMAN_REVIEW_REQUIRED")
    GEMINI_FLASH_MODEL: str = Field(default="gemini-2.5-flash", alias="GEMINI_FLASH_MODEL")

    # --- Voice/SLM pipeline (Gemma first for on-device layers) ---
    VOICE_SLM_FIRST: bool = Field(default=True, alias="VOICE_SLM_FIRST")
    VOICE_SLM_MODEL: str = Field(
        default="", alias="VOICE_SLM_MODEL"
    )  # falls back to LLM_GEMMA_MODEL
    VOICE_GCS_PREFIX: str = Field(
        default="call_recording/Vaishnavi-samp/", alias="VOICE_GCS_PREFIX"
    )

    @property
    def voice_slm_model(self) -> str:
        return self.VOICE_SLM_MODEL or self.LLM_GEMMA_MODEL

    @property
    def admin_emails(self) -> set[str]:
        return {e.strip().lower() for e in self.ADMIN_EMAILS.split(",") if e.strip()}

    @property
    def google_allowed_emails(self) -> set[str]:
        return {e.strip().lower() for e in self.GOOGLE_ALLOWED_EMAILS.split(",") if e.strip()}

    # --- Event workbook / WhatsApp scheduling ---
    # The workbook is not shipped in the container, so imports are uploaded
    # through the API; EVENTS_WORKBOOK_NAME is the local-data fallback name.
    EVENTS_WORKBOOK_NAME: str = Field(default="events list.xlsx", alias="EVENTS_WORKBOOK_NAME")
    EVENTS_LOCAL_DIR: str = Field(default="data", alias="EVENTS_LOCAL_DIR")
    EVENTS_MAX_RECIPIENTS_PER_MESSAGE: int = Field(
        default=200, alias="EVENTS_MAX_RECIPIENTS_PER_MESSAGE"
    )
    EVENTS_DEFAULT_LEAD_MINUTES: int = Field(default=60, alias="EVENTS_DEFAULT_LEAD_MINUTES")

    # --- Security ---
    SECRET_KEY: str = Field(default="change-this-secret", alias="SECRET_KEY")
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=60, alias="ACCESS_TOKEN_EXPIRE_MINUTES")

    # --- Runtime guardrails ---
    ALLOWED_HOSTS: str = Field(default="localhost,127.0.0.1,testserver", alias="ALLOWED_HOSTS")
    MAX_REQUEST_BYTES: int = Field(default=1_048_576, alias="MAX_REQUEST_BYTES")
    RATE_LIMIT_ENABLED: bool = Field(default=False, alias="RATE_LIMIT_ENABLED")
    AUTH_RATE_LIMIT: int = Field(default=10, alias="AUTH_RATE_LIMIT")
    API_RATE_LIMIT: int = Field(default=120, alias="API_RATE_LIMIT")

    # --- Data governance ---
    GOVERNANCE_ENABLED: bool = Field(default=True, alias="GOVERNANCE_ENABLED")
    PII_REDACTION_ENABLED: bool = Field(default=True, alias="PII_REDACTION_ENABLED")
    AUDIT_LOG_ENABLED: bool = Field(default=True, alias="AUDIT_LOG_ENABLED")
    RETENTION_DAYS_AUDIT: int = Field(default=365, alias="RETENTION_DAYS_AUDIT")
    RETENTION_DAYS_CONTACTS: int = Field(default=730, alias="RETENTION_DAYS_CONTACTS")

    # --- Cost-optimised SLM routing ---
    LLM_ENABLED: bool = Field(default=False, alias="LLM_ENABLED")
    LLM_TIMEOUT_SECONDS: int = Field(default=60, alias="LLM_TIMEOUT_SECONDS")
    LLM_MAX_INPUT_CHARS: int = Field(default=20_000, alias="LLM_MAX_INPUT_CHARS")
    LLM_MAX_OUTPUT_CHARS: int = Field(default=40_000, alias="LLM_MAX_OUTPUT_CHARS")
    LLM_MONTHLY_TOKEN_BUDGET: int = Field(default=5_000_000, alias="LLM_MONTHLY_TOKEN_BUDGET")
    LLM_ENFORCE_BUDGET: bool = Field(default=True, alias="LLM_ENFORCE_BUDGET")
    LLM_LOCAL_BASE_URL: str = Field(default="http://localhost:11434", alias="LLM_LOCAL_BASE_URL")
    LLM_LOCAL_NANO_MODEL: str = Field(default="qwen2.5:0.5b", alias="LLM_LOCAL_NANO_MODEL")
    LLM_LOCAL_MODEL: str = Field(default="qwen2.5:3b", alias="LLM_LOCAL_MODEL")
    LLM_CHAT_LOCAL_MODEL: str = Field(default="gemma3:4b", alias="LLM_CHAT_LOCAL_MODEL")
    LLM_LOCAL_MEDIUM_MODEL: str = Field(default="llama3.1:8b", alias="LLM_LOCAL_MEDIUM_MODEL")
    LLM_CLOUD_FLASH_MODEL: str = Field(default="gemini-2.0-flash", alias="LLM_CLOUD_FLASH_MODEL")
    LLM_CLOUD_MODEL: str = Field(default="gemini-2.5-pro", alias="LLM_CLOUD_MODEL")
    LLM_GEMMA_MODEL: str = Field(default="gemma-4-27b-it", alias="LLM_GEMMA_MODEL")

    # --- CORS ---
    CORS_ORIGINS: str = Field(
        default="http://localhost:3000,http://localhost:8000", alias="CORS_ORIGINS"
    )

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def redis_url(self) -> str:
        if self.REDIS_URL:
            return self.REDIS_URL
        return f"redis://{self.REDIS_HOST}:{self.REDIS_PORT}/{self.REDIS_DB}"

    @property
    def allowed_host_list(self) -> list[str]:
        return [host.strip() for host in self.ALLOWED_HOSTS.split(",") if host.strip()]

    @property
    def google_signin_configured(self) -> bool:
        """True only for a real OAuth web client id (not the .env.example placeholder)."""
        client_id = (self.GOOGLE_CLIENT_ID or "").strip()
        if not client_id.endswith(".apps.googleusercontent.com"):
            return False
        if client_id.startswith("your-client-id"):
            return False
        return True

    @property
    def google_gmail_oauth_configured(self) -> bool:
        return bool(
            self.GMAIL_OAUTH_ENABLED
            and self.google_signin_configured
            and self.GOOGLE_CLIENT_SECRET.strip()
            and self.GOOGLE_OAUTH_REDIRECT_URI.strip()
        )

    @property
    def auth_dev_allowed_list(self) -> list[str]:
        return [
            email.strip().lower()
            for email in self.AUTH_DEV_ALLOWED_EMAILS.split(",")
            if email.strip()
        ]

    def gmail_organization(self, email: str, domain: str = "") -> str:
        normalized_email = _clean_env_value(email).lower()
        normalized_domain = _clean_env_value(domain).lower()
        kalika_addresses = {
            _clean_env_value(address).lower()
            for address in (
                self.GMAIL_ADDRESS_KALIKA,
                self.GMAIL_ADDRESS_KALIKA2,
                self.GMAIL_ADDRESS,
            )
        }
        kalika_addresses.discard("")
        if (
            normalized_email in kalika_addresses
            or normalized_domain == "kalika.local"
            or normalized_email.endswith("@kalika.local")
        ):
            return "kalika"
        return "kalisoftai"

    def _with_smtp_override(self, address: str, password: str) -> tuple[str, str]:
        explicit_address = _clean_env_value(self.SMTP_USER)
        if explicit_address and explicit_address.lower() == address.lower():
            explicit_password = _clean_env_value(self.SMTP_PASSWORD)
            if explicit_password:
                password = explicit_password
        return address, password

    def gmail_credentials(self, organization: str) -> tuple[str, str]:
        legacy_address = _clean_env_value(self.GMAIL_ADDRESS)
        legacy_password = _clean_env_value(self.GMAIL_APP_PASSWORD)
        if organization == "kalika":
            address = _clean_env_value(self.GMAIL_ADDRESS_KALIKA) or legacy_address
            password = _clean_env_value(self.GMAIL_APP_PASSWORD_KALIKA) or legacy_password
        elif organization == "kalisoftai":
            address = _clean_env_value(self.GMAIL_ADDRESS_KALISOFTAI) or legacy_address
            password = _clean_env_value(self.GMAIL_APP_PASSWORD_KALISOFTAI) or legacy_password
        else:
            raise ValueError(f"Unknown Gmail organization: {organization}")
        return self._with_smtp_override(address, password)

    def gmail_credentials_for_key(self, organization: str, sender_key: str) -> tuple[str, str]:
        if not sender_key or sender_key == "default":
            return self.gmail_credentials(organization)
        if organization == "kalika":
            if sender_key == "kalika":
                return self.gmail_credentials("kalika")
            if sender_key == "kalika2":
                return self._with_smtp_override(
                    _clean_env_value(self.GMAIL_ADDRESS_KALIKA2),
                    _clean_env_value(self.GMAIL_APP_PASSWORD_KALIKA2),
                )
        if organization == "kalisoftai" and sender_key == "kalisoftai":
            return self.gmail_credentials("kalisoftai")
        raise ValueError(f"Unknown sender key: {sender_key}")

    def gmail_senders(self, email: str, domain: str = "") -> list[dict[str, str | bool]]:
        organization = self.gmail_organization(email, domain)
        if organization == "kalika":
            profiles = (
                ("kalika", "Kalika sales", lambda: self.gmail_credentials("kalika")),
                (
                    "kalika2",
                    "Kalika primary",
                    lambda: self.gmail_credentials_for_key("kalika", "kalika2"),
                ),
            )
        else:
            profiles = (("kalisoftai", "KalisoftAI", lambda: self.gmail_credentials("kalisoftai")),)

        senders: list[dict[str, str | bool]] = []
        seen: set[str] = set()
        for key, label, loader in profiles:
            try:
                address, password = loader()
            except ValueError:
                continue
            normalized = address.strip().lower()
            if not address or not password or not normalized or normalized in seen:
                continue
            seen.add(normalized)
            senders.append(
                {
                    "key": key,
                    "email_address": address,
                    "label": label,
                    "is_default": not senders,
                }
            )
        return senders

    @model_validator(mode="after")
    def validate_security_settings(self):
        default_address = _clean_env_value(self.GMAIL_ADDRESS_KALISOFTAI or self.GMAIL_ADDRESS)
        default_password = _clean_env_value(
            self.GMAIL_APP_PASSWORD_KALISOFTAI or self.GMAIL_APP_PASSWORD
        )
        if "@" in self.SMTP_HOST:
            self.SMTP_HOST = "smtp.gmail.com"
        if not self.SMTP_HOST and default_address:
            self.SMTP_HOST = "smtp.gmail.com"
        if not self.SMTP_USER:
            self.SMTP_USER = default_address
        if not self.SMTP_PASSWORD:
            self.SMTP_PASSWORD = default_password
        if not self.IMAP_HOST and default_address:
            self.IMAP_HOST = "imap.gmail.com"
        if not self.IMAP_USER:
            self.IMAP_USER = default_address
        if len(self.SECRET_KEY) < 32 or self.SECRET_KEY == "change-this-secret":
            raise ValueError("SECRET_KEY must be at least 32 characters and non-default")
        if self.ACCESS_TOKEN_EXPIRE_MINUTES < 5 or self.ACCESS_TOKEN_EXPIRE_MINUTES > 1440:
            raise ValueError("ACCESS_TOKEN_EXPIRE_MINUTES must be between 5 and 1440")
        if self.MAX_REQUEST_BYTES < 16_384:
            raise ValueError("MAX_REQUEST_BYTES must be at least 16384")
        if self.ENV.lower() == "production":
            if self.AUTH_DEV_MODE and not self.auth_dev_allowed_list:
                raise ValueError(
                    "AUTH_DEV_MODE must be false in production unless "
                    "AUTH_DEV_ALLOWED_EMAILS restricts it to specific emails"
                )
            required = {
                "GOOGLE_CLIENT_ID": self.GOOGLE_CLIENT_ID,
                "GOOGLE_CLOUD_PROJECT": self.GOOGLE_CLOUD_PROJECT,
            }
            missing = [name for name, value in required.items() if not value.strip()]
            if missing:
                raise ValueError(f"Missing production security settings: {', '.join(missing)}")
            if not self.CORS_ORIGINS.strip() or any(
                "*" in origin for origin in self.cors_origin_list
            ):
                raise ValueError("Production CORS_ORIGINS must list explicit origins")
            if not self.allowed_host_list or any("*" in host for host in self.allowed_host_list):
                raise ValueError("Production ALLOWED_HOSTS must be restricted")
            if not self.PII_REDACTION_ENABLED:
                raise ValueError("PII_REDACTION_ENABLED must be true in production")
            if not self.AUDIT_LOG_ENABLED:
                raise ValueError("AUDIT_LOG_ENABLED must be true in production")
            if self.WHATSAPP_ENABLED:
                meta_ready = bool(self.WHATSAPP_API_KEY and self.WHATSAPP_PHONE_NUMBER_ID)
                if not meta_ready and not self.WECHATY_GATEWAY_TOKEN:
                    raise ValueError(
                        "WECHATY_GATEWAY_TOKEN is required when WHATSAPP_ENABLED is true"
                    )
                if not meta_ready and not self.WECHATY_WEBHOOK_SECRET:
                    raise ValueError(
                        "WECHATY_WEBHOOK_SECRET is required when WHATSAPP_ENABLED is true"
                    )
        if self.LLM_MONTHLY_TOKEN_BUDGET < 1:
            raise ValueError("LLM_MONTHLY_TOKEN_BUDGET must be positive")
        if self.LLM_MAX_INPUT_CHARS < 1024:
            raise ValueError("LLM_MAX_INPUT_CHARS must be at least 1024")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
