import os
from dotenv import load_dotenv
from sqlalchemy import create_engine

load_dotenv()  # local pe .env padhne ke liye

DATABASE_URL = os.getenv("DATABASE_URL")
engine = create_engine(DATABASE_URL, pool_pre_ping=True)