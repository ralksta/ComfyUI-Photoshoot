"""Unit tests for mono.wandle_tensor / VALIDATE_INPUTS and dataset.speichere."""

import pytest

from nodes import dataset, mono


def test_monochrome_validate_inputs():
    assert mono.Krea2Monochrome.VALIDATE_INPUTS("Neutral", 1.0) is True
    assert mono.Krea2Monochrome.VALIDATE_INPUTS("Sepia (warm)", 0.5) is True
    assert isinstance(mono.Krea2Monochrome.VALIDATE_INPUTS("Neon", 1.0), str)
    assert isinstance(mono.Krea2Monochrome.VALIDATE_INPUTS("Neutral", -0.1), str)
    assert isinstance(mono.Krea2Monochrome.VALIDATE_INPUTS("Neutral", 1.5), str)
    assert isinstance(mono.Krea2Monochrome.VALIDATE_INPUTS("Neutral", True), str)


def test_wandle_tensor_fast_paths_cache_and_shapes(torch_mod):
    mono._LUMA_CACHE.clear()
    mono._TINT_CACHE.clear()

    # Invalid channel count (< 3)
    with pytest.raises(ValueError, match="at least 3 channels"):
        mono.wandle_tensor(torch_mod.zeros(1, 4, 4, 2))

    rgb = torch_mod.rand(2, 6, 6, 3, requires_grad=True)
    # staerke <= 0.0 fast-path preserves RGB values without tracking grad
    unchanged = mono.wandle_tensor(rgb, staerke=0.0)
    assert not unchanged.requires_grad
    assert torch_mod.allclose(unchanged, rgb.detach().clamp(0.0, 1.0))

    # Full neutral monochrome
    neutral = mono.wandle_tensor(rgb, toenung="Neutral", staerke=1.0)
    assert not neutral.requires_grad
    assert neutral.shape == rgb.shape
    assert torch_mod.allclose(neutral[..., 0], neutral[..., 1])
    assert torch_mod.allclose(neutral[..., 1], neutral[..., 2])
    assert (rgb.device, rgb.dtype) in mono._LUMA_CACHE

    # Cached tint weights + RGBA alpha preservation
    rgba = torch_mod.rand(1, 4, 4, 4)
    sepia = mono.wandle_tensor(rgba, toenung="Sepia (warm)", staerke=0.5)
    assert sepia.shape == rgba.shape
    assert torch_mod.allclose(sepia[..., 3], rgba[..., 3].clamp(0.0, 1.0))
    assert any(k[0] == (1.0, 0.94, 0.84) for k in mono._TINT_CACHE)


def test_dataset_helpers_and_speichere(tmp_path, pil_image, numpy_mod):
    assert dataset.ordnername("../Mein Set!!") == "Mein Set"
    assert dataset.ordnername("...") == "character"
    assert dataset.mit_trigger("smiling", "AnnaX") == "AnnaX, smiling"
    assert dataset.mit_trigger("AnnaX, smiling", "AnnaX") == "AnnaX, smiling"

    class FakeTensor:
        def __init__(self, arr):
            self._arr = arr

        def cpu(self):
            return self

        def numpy(self):
            return self._arr

    batch = [FakeTensor(numpy_mod.full((4, 4, 3), 0.5, dtype=numpy_mod.float32))]
    out_dir = tmp_path / "ds_single"
    names = dataset.speichere(batch, "standing", 7, str(out_dir), trigger="MajaX")
    assert names == ["0007.png"]
    assert (out_dir / "0007.png").is_file()
    assert (out_dir / "0007.txt").read_text(encoding="utf-8") == "MajaX, standing\n"
    with pil_image.open(out_dir / "0007.png") as img:
        assert img.size == (4, 4)

    batch2 = [FakeTensor(numpy_mod.zeros((2, 2, 3), dtype=numpy_mod.float32)) for _ in range(2)]
    out_dir2 = tmp_path / "ds_multi"
    names2 = dataset.speichere(batch2, "walking", 2, str(out_dir2))
    assert names2 == ["0002_1.png", "0002_2.png"]
    assert (out_dir2 / "0002_2.txt").read_text(encoding="utf-8") == "walking\n"
