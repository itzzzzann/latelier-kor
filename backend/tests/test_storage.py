import pytest

from app.modules.monitoring.storage import FileStorage


def test_file_storage_roundtrip(tmp_path):
    st = FileStorage(str(tmp_path / "photos"))
    st.put("u1/c1/front.jpg", b"abc", "image/jpeg")
    assert st.get("u1/c1/front.jpg") == b"abc"
    st.delete("u1/c1/front.jpg")
    st.delete("u1/c1/front.jpg")  # повторне видалення без помилки
    with pytest.raises(FileNotFoundError):
        st.get("u1/c1/front.jpg")


def test_file_storage_rejects_escape(tmp_path):
    st = FileStorage(str(tmp_path / "photos"))
    with pytest.raises(ValueError):
        st.put("../evil", b"x", "text/plain")
