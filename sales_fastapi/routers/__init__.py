from .ai import router as ai_router
from .approvals import router as approvals_router
from .auth import router as auth_router
from .business_kpi import router as business_kpi_router
from .campaigns import router as campaigns_router
from .catalog import router as catalog_router
from .contacts import router as contacts_router
from .customer_engagement import router as customer_engagement_router
from .dashboard import router as dashboard_router
from .email import router as email_router
from .erp import router as erp_router
from .events import router as events_router
from .feedback import router as feedback_router
from .feedback_pipeline import router as feedback_pipeline_router
from .google_analytics import router as google_analytics_router
from .google_email import router as google_email_router
from .governance import governance_router, llm_router
from .instore import router as instore_router
from .journey import router as journey_router
from .knowledge_graph import router as knowledge_graph_router
from .marketing_companies import router as marketing_companies_router
from .media import router as media_router
from .ops import router as ops_router
from .outreach_forms import router as outreach_forms_router
from .outreach_whatsapp import router as outreach_whatsapp_router
from .enhanced_import import router as enhanced_import_router
from .public_links import router as public_links_router
from .sales import router as sales_router
from .sales_activity import router as sales_activity_router
from .sales_ops import router as sales_ops_router
from .scheduler import router as scheduler_router
from .social import router as social_router
from .storypoints import router as storypoints_router
from .studio import router as studio_router
from .sync import router as sync_router
from .system import router as system_router
from .tally import router as tally_router
from .team import router as team_router
from .templates import router as templates_router
from .users import router as users_router
from .visits import router as visits_router
from .voice import router as voice_router
from .whatsapp import router as whatsapp_router

__all__ = [
    "ai_router",
    "approvals_router",
    "auth_router",
    "business_kpi_router",
    "campaigns_router",
    "catalog_router",
    "contacts_router",
    "customer_engagement_router",
    "dashboard_router",
    "email_router",
    "erp_router",
    "events_router",
    "feedback_router",
    "feedback_pipeline_router",
    "google_analytics_router",
    "google_email_router",
    "journey_router",
    "ops_router",
    "outreach_forms_router",
    "outreach_whatsapp_router",
    "public_links_router",
    "governance_router",
    "instore_router",
    "knowledge_graph_router",
    "llm_router",
    "marketing_companies_router",
    "media_router",
    "sales_router",
    "sales_activity_router",
    "sales_ops_router",
    "scheduler_router",
    "social_router",
    "storypoints_router",
    "studio_router",
    "sync_router",
    "system_router",
    "tally_router",
    "team_router",
    "templates_router",
    "users_router",
    "visits_router",
    "voice_router",
    "whatsapp_router",
    "enhanced_import_router",
]
