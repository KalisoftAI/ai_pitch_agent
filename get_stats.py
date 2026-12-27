from sales_fastapi.database import Base, engine, SessionLocal
from sqlalchemy import inspect, func
from sales_fastapi.models import MarketingCompany, Contact, JourneyEvent

inspector = inspect(engine)

# Check MarketingCompany table structure
print('=== MarketingCompany columns ===')
mc_cols = inspector.get_columns('marketing_companies')
for col in mc_cols:
    print(f"  {col['name']}: {col['type']}")

print()
print('=== Contact columns ===')
contact_cols = inspector.get_columns('contacts')
for col in contact_cols:
    print(f"  {col['name']}: {col['type']}")

print()
print('=== JourneyEvent columns ===')
je_cols = inspector.get_columns('journey_events')
for col in je_cols:
    print(f"  {col['name']}: {col['type']}")

print()
print('=== Querying data ===')

session = SessionLocal()

# Get marketing companies count and status breakdown
print('=== Marketing Companies ===')
mc_count = session.query(func.count(MarketingCompany.id)).scalar()
print(f'Total marketing companies: {mc_count}')

mc_stats = session.query(
    MarketingCompany.deal_status,
    func.count(MarketingCompany.id).label('count')
).group_by(MarketingCompany.deal_status).all()
print('By deal_status:')
for stat in mc_stats:
    print(f"  {stat.deal_status}: {stat.count}")

# Get total contacts
print()
print('=== Contacts ===')
contact_count = session.query(func.count(Contact.id)).scalar()
print(f'Total contacts: {contact_count}')

# Get journey events
print()
print('=== Journey Events ===')
je_count = session.query(func.count(JourneyEvent.id)).scalar()
print(f'Total journey events: {je_count}')

je_stats = session.query(
    JourneyEvent.outcome,
    func.count(JourneyEvent.id).label('count')
).group_by(JourneyEvent.outcome).all()
print('By outcome:')
for stat in je_stats:
    print(f"  {stat.outcome}: {stat.count}")

session.close()

print()
print('=== Done ===')