"""Документы сотрудника на подпись (лично в HR или электронно)."""

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select

from .database import get_session
from .models import Document, DocumentCreate, DocumentRead, DocKind, User, Role
from .auth import get_current_user, require_role

router = APIRouter(prefix="/documents", tags=["documents"])


@router.get("/my", response_model=list[DocumentRead])
def my_documents(session: Session = Depends(get_session), user: User = Depends(get_current_user)):
    if not user.employee_id:
        return []
    return session.exec(select(Document)
                        .where(Document.employee_id == user.employee_id)
                        .order_by(Document.signed, Document.created_at)).all()


# Назначить документ сотруднику — только HR.
@router.post("", response_model=DocumentRead, status_code=201)
def create_document(data: DocumentCreate, session: Session = Depends(get_session),
                    _: User = Depends(require_role(Role.hr))):
    doc = Document.model_validate(data)
    session.add(doc)
    session.commit()
    session.refresh(doc)
    return doc


# Электронная подпись документа владельцем.
@router.post("/{doc_id}/sign", response_model=DocumentRead)
def sign_document(doc_id: int, session: Session = Depends(get_session),
                  user: User = Depends(get_current_user)):
    doc = session.get(Document, doc_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Document not found")
    if doc.employee_id != user.employee_id:
        raise HTTPException(status_code=403, detail="Not enough permissions")
    if doc.kind != DocKind.electronic:
        raise HTTPException(status_code=400, detail="Документ подписывается лично в HR")
    doc.signed = True
    session.add(doc)
    session.commit()
    session.refresh(doc)
    return doc
