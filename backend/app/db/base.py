"""Base database declaration importing all models to ensure complete metadata registration."""
from app.db.session import Base

# Import all models to register their tables in Base.metadata
import app.models.identity  # noqa: F401
import app.models.settings  # noqa: F401
import app.models.leads  # noqa: F401
import app.models.properties  # noqa: F401
import app.models.property_master  # noqa: F401
import app.models.inquiries  # noqa: F401
import app.models.callbacks  # noqa: F401
import app.models.property_verification  # noqa: F401
import app.models.owner_requests  # noqa: F401
import app.models.ai_agents  # noqa: F401
import app.models.franchise  # noqa: F401
import app.models.opportunities  # noqa: F401
import app.models.feedback  # noqa: F401
import app.models.projects  # noqa: F401
import app.models.testimonials  # noqa: F401
import app.models.facilities  # noqa: F401
import app.models.ad_banners  # noqa: F401
import app.models.documents  # noqa: F401
import app.models.guide_agent  # noqa: F401
import app.models.voice_calls  # noqa: F401
import app.models.notifications  # noqa: F401

__all__ = ["Base"]
