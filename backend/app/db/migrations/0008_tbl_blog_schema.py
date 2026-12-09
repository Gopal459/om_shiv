"""Migration 0008: Create blog cms tables (tbl_blog, tbl_blog_category, tbl_blog_author, tbl_blog_tags, tbl_blog_comments)."""
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    is_sqlite = "sqlite" in str(engine.url)

    async with engine.begin() as conn:
        if is_sqlite:
            # 1. tbl_blog_category
            await conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS tbl_blog_category (
                        blog_category_id INTEGER PRIMARY KEY AUTOINCREMENT,
                        name VARCHAR(264) NOT NULL,
                        slug VARCHAR(264) NOT NULL,
                        meta_title TEXT NULL,
                        meta_keyword TEXT NULL,
                        meta_description TEXT NULL,
                        status INTEGER NOT NULL DEFAULT 1,
                        created_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        modified_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                    );
                    """
                )
            )

            # 2. tbl_blog_author
            await conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS tbl_blog_author (
                        author_id INTEGER PRIMARY KEY AUTOINCREMENT,
                        author_name VARCHAR(264) NOT NULL,
                        description TEXT NOT NULL,
                        status INTEGER NOT NULL DEFAULT 0,
                        image VARCHAR(264) NOT NULL,
                        created_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        modified_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                    );
                    """
                )
            )

            # 3. tbl_blog_tags
            await conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS tbl_blog_tags (
                        blog_tag_id INTEGER PRIMARY KEY AUTOINCREMENT,
                        name VARCHAR(264) NOT NULL UNIQUE,
                        slug VARCHAR(264) NOT NULL UNIQUE,
                        status INTEGER NOT NULL DEFAULT 1,
                        created_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        modified_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                    );
                    """
                )
            )

            # 4. tbl_blog
            await conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS tbl_blog (
                        blog_id INTEGER PRIMARY KEY AUTOINCREMENT,
                        blog_category VARCHAR(264) NOT NULL DEFAULT '0',
                        blog_title VARCHAR(264) NOT NULL UNIQUE,
                        blog_title_hindi TEXT NULL,
                        slug VARCHAR(264) NOT NULL UNIQUE,
                        author_name INTEGER NOT NULL DEFAULT 0,
                        blog_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        short_description TEXT NOT NULL,
                        description TEXT NOT NULL,
                        description_hindi TEXT NULL,
                        tags_id VARCHAR(264) NOT NULL DEFAULT '0',
                        image VARCHAR(264) NOT NULL,
                        meta_title TEXT NOT NULL,
                        meta_keyword TEXT NOT NULL,
                        meta_description TEXT NOT NULL,
                        status INTEGER NOT NULL DEFAULT 0,
                        feature INTEGER NOT NULL DEFAULT 0,
                        homepage_status INTEGER NOT NULL DEFAULT 0,
                        total_view INTEGER NOT NULL DEFAULT 0,
                        created_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        modified_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                    );
                    """
                )
            )

            # 5. tbl_blog_comments
            await conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS tbl_blog_comments (
                        blog_comm_id INTEGER PRIMARY KEY AUTOINCREMENT,
                        blog_id INTEGER NOT NULL,
                        comment_id INTEGER NOT NULL DEFAULT 0,
                        name VARCHAR(264) NOT NULL,
                        email VARCHAR(264) NOT NULL,
                        comment TEXT NOT NULL,
                        total_like INTEGER NOT NULL DEFAULT 0,
                        status INTEGER NOT NULL DEFAULT 0,
                        comment_by VARCHAR(264) NOT NULL DEFAULT 'user',
                        created_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        modified_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                    );
                    """
                )
            )

        else:
            # PostgreSQL DDL
            await conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS tbl_blog_category (
                        blog_category_id SERIAL PRIMARY KEY,
                        name VARCHAR(264) NOT NULL,
                        slug VARCHAR(264) NOT NULL,
                        meta_title TEXT NULL,
                        meta_keyword TEXT NULL,
                        meta_description TEXT NULL,
                        status INTEGER NOT NULL DEFAULT 1,
                        created_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        modified_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
                    );
                    """
                )
            )
            await conn.execute(text("CREATE INDEX IF NOT EXISTS idx_cat_slug ON tbl_blog_category(slug);"))

            await conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS tbl_blog_author (
                        author_id SERIAL PRIMARY KEY,
                        author_name VARCHAR(264) NOT NULL,
                        description TEXT NOT NULL,
                        status INTEGER NOT NULL DEFAULT 0,
                        image VARCHAR(264) NOT NULL,
                        created_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        modified_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
                    );
                    """
                )
            )

            await conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS tbl_blog_tags (
                        blog_tag_id SERIAL PRIMARY KEY,
                        name VARCHAR(264) NOT NULL UNIQUE,
                        slug VARCHAR(264) NOT NULL UNIQUE,
                        status INTEGER NOT NULL DEFAULT 1,
                        created_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        modified_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
                    );
                    """
                )
            )

            await conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS tbl_blog (
                        blog_id SERIAL PRIMARY KEY,
                        blog_category VARCHAR(264) NOT NULL DEFAULT '0',
                        blog_title VARCHAR(264) NOT NULL UNIQUE,
                        blog_title_hindi TEXT NULL,
                        slug VARCHAR(264) NOT NULL UNIQUE,
                        author_name INTEGER NOT NULL DEFAULT 0,
                        blog_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        short_description TEXT NOT NULL,
                        description TEXT NOT NULL,
                        description_hindi TEXT NULL,
                        tags_id VARCHAR(264) NOT NULL DEFAULT '0',
                        image VARCHAR(264) NOT NULL,
                        meta_title TEXT NOT NULL,
                        meta_keyword TEXT NOT NULL,
                        meta_description TEXT NOT NULL,
                        status INTEGER NOT NULL DEFAULT 0,
                        feature INTEGER NOT NULL DEFAULT 0,
                        homepage_status INTEGER NOT NULL DEFAULT 0,
                        total_view INTEGER NOT NULL DEFAULT 0,
                        created_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        modified_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
                    );
                    """
                )
            )
            await conn.execute(text("CREATE INDEX IF NOT EXISTS idx_blog_author ON tbl_blog(author_name);"))
            await conn.execute(text("CREATE INDEX IF NOT EXISTS idx_blog_status ON tbl_blog(status);"))

            await conn.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS tbl_blog_comments (
                        blog_comm_id SERIAL PRIMARY KEY,
                        blog_id INTEGER NOT NULL,
                        comment_id INTEGER NOT NULL DEFAULT 0,
                        name VARCHAR(264) NOT NULL,
                        email VARCHAR(264) NOT NULL,
                        comment TEXT NOT NULL,
                        total_like INTEGER NOT NULL DEFAULT 0,
                        status INTEGER NOT NULL DEFAULT 0,
                        comment_by VARCHAR(264) NOT NULL DEFAULT 'user',
                        created_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        modified_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
                    );
                    """
                )
            )
            await conn.execute(text("CREATE INDEX IF NOT EXISTS idx_blog_id ON tbl_blog_comments(blog_id);"))
            await conn.execute(text("CREATE INDEX IF NOT EXISTS idx_comment_id ON tbl_blog_comments(comment_id);"))
