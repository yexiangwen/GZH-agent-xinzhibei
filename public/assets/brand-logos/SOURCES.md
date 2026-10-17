# Product-brand logo assets

Historical catalog from the first three-brand prototype. Since the user's
2026-10-17 correction, newly generated articles use uploaded Logos only; the
runtime does not import this catalog. Existing drafts and their copied assets
are preserved. The provenance below documents that older release.

Retrieved and visually checked on 2026-10-15. These exact official marks identify
the product brand in a small, explicitly labelled article block. They do not
identify the article publisher or imply approval, sponsorship, or affiliation.
They are not a source of product facts. Trademark rights remain with their owners.

| Asset | Official source | Preparation |
| --- | --- | --- |
| `apple.png` | [Apple home page](https://www.apple.com/), navigation Apple SVG | Preserved the exact SVG path in `apple-source.svg`; trimmed transparent whitespace and rasterized at 96 px high. |
| `huawei.png` | [Huawei home page](https://www.huawei.com/en/); [official header artwork](https://www.huawei.com/-/media/hcomponent-header/1.0.1.20260908162100/component/img/huawei_logo.png) | Downloaded the official header PNG; trimmed transparent whitespace and proportionally resized to 96 px high. |
| `samsung.png` | [Samsung brand identity: logo](https://www.samsung.com/us/about-us/brand-identity/logo/), navigation Samsung SVG | Preserved the exact SVG artwork in `samsung-source.svg`; normalized SVG attribute casing, trimmed transparent whitespace and rasterized at 300 px wide. |

The application never downloads a logo at article-generation time. The catalog is
fixed in server code and copies its bundled raster to the authorized library via
the existing storage adapter, flattening onto white and encoding JPEG for WeChat.
An explicitly named user-uploaded logo in the same library takes precedence.
Brand matching uses supplied product filenames, confirmed topics, and ready
user-uploaded document contents. Prompt-only
brands, unknown brands and conflicting product brands do not trigger insertion.
