"""Sphinx configuration for the AnatoLab documentation.

The pages are plain Markdown parsed by MyST and rendered with the Furo
theme. See docs/requirements.txt for the pinned toolchain and
.readthedocs.yaml for how ReadTheDocs invokes this build.

The light mode wears AnatoLab's own Clinical palette (the app's house
theme — the calm scrub-green/blue medical-software look) through
_static/anatolab.css; the dark mode mirrors the app's "night lab".
"""

# -- Project information -----------------------------------------------------

project = "AnatoLab"
author = "Hossam Magdy Balaha"
copyright = "© Hossam Magdy Balaha — MIT (code), CC BY-SA 4.0 (authored content)"

# The first public release is v0.1.0 (the version lives in package.json and
# the release artifacts); the documentation itself carries no version
# strings — every page describes the app as published.

# -- General configuration ---------------------------------------------------

extensions = [
    "myst_parser",
    # card grids, tab sets and dropdowns — the guide pages' visual layer
    "sphinx_design",
]

# -- MyST (Markdown) options -------------------------------------------------

# Anchor links for the first three heading levels.
myst_heading_anchors = 3

# Keep the MyST extension set minimal — plain Markdown plus core MyST
# directives (the {note}/{tip}/{warning} admonition blocks) plus the
# sphinx-design components ({card}, {tab-set}, {dropdown}) cover every
# page; no extra MyST syntax is used.
myst_enable_extensions = [
    # ::: colon fences beside the classic ``` fences — the nesting-friendly
    # spelling for the sphinx-design grids/tab sets inside pages
    "colon_fence",
]

# -- Options for HTML output ---------------------------------------------------

html_theme = "furo"
html_title = "AnatoLab"

# Canonical URL of the published docs (ReadTheDocs).
html_baseurl = "https://anatolab.readthedocs.io/"

# The app icon — the browser TAB icon and the sidebar logo, copied from
# public/ into docs/_static so the docs ship the exact AnatoLab icon
# assets.
html_favicon = "_static/favicon.png"
html_logo = "_static/logo.png"

# Custom static files (the Clinical-theme polish stylesheet lives here).
html_static_path = ["_static"]
html_css_files = ["anatolab.css"]

# Furo's view/edit-on-GitHub buttons for every page.
html_theme_options = {
    "source_repository": "https://github.com/HossamBalaha/AnatoLab",
    "source_branch": "main",
    "source_directory": "docs/",
    "top_of_page_buttons": ["view", "edit"],
}
