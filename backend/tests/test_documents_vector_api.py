"""Tests for Admin Document Upload, Vector DB Indexing, Semantic Search & Deletion."""

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_document_upload_vector_search_and_delete(auth_client_md: AsyncClient):
    content = (
        b"Propira RERA Guidelines: All residential projects in Tijara Road and Tapukara "
        b"must display RERA registration numbers and verified carpet area details."
    )
    up = await auth_client_md.post(
        "/v1/documents/upload",
        data={"title": "Alwar RERA Guide", "category": "RERA & Legal"},
        files={"file": ("rera_guide.txt", content, "text/plain")},
    )
    assert up.status_code == 201
    doc = up.json()["document"]
    assert doc["title"] == "Alwar RERA Guide"
    assert doc["chunk_count"] >= 1
    assert doc["status"] == "INDEXED"
    doc_id = doc["id"]

    lst = await auth_client_md.get("/v1/documents")
    assert lst.status_code == 200
    assert any(d["id"] == doc_id for d in lst.json()["items"])

    srch = await auth_client_md.post(
        "/v1/documents/search",
        json={"query": "Tijara Road RERA registration", "top_k": 3},
    )
    assert srch.status_code == 200
    matches = srch.json()["matches"]
    assert len(matches) >= 1
    assert matches[0]["document_id"] == doc_id
    assert "Tijara Road" in matches[0]["content"]

    rag = await auth_client_md.post(
        "/v1/public/ai-docs-chat",
        json={"query": "What are the RERA rules for Tijara Road?"},
    )
    assert rag.status_code == 200
    rag_data = rag.json()
    assert rag_data["success"] is True
    assert len(rag_data["sources"]) >= 1
    assert rag_data["sources"][0]["document_id"] == doc_id
    assert len(rag_data["answer"]) > 10

    dlt = await auth_client_md.delete(f"/v1/documents/{doc_id}")
    assert dlt.status_code == 200
    assert dlt.json()["deleted"] is True


@pytest.mark.asyncio
async def test_document_batch_multi_upload(auth_client_md: AsyncClient):
    f1 = b"UIT Alwar DLC Rate Circular 2026 for Scheme No. 2 and Tijara Road."
    f2 = b"Rajasthan RERA Registration Checklist for residential plots and group housing."
    res = await auth_client_md.post(
        "/v1/documents/upload-batch",
        data={"category": "RERA & Legal"},
        files=[
            ("files", ("dlc_rates.txt", f1, "text/plain")),
            ("files", ("rera_checklist.md", f2, "text/markdown")),
        ],
    )
    assert res.status_code == 201
    body = res.json()
    assert body["success"] is True
    assert body["total_uploaded"] == 2
    assert body["total_failed"] == 0
    assert len(body["uploaded"]) == 2

    # Clean up uploaded docs
    for d in body["uploaded"]:
        dlt = await auth_client_md.delete(f"/v1/documents/{d['id']}")
        assert dlt.status_code == 200
