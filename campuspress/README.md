# The study page on CampusPress

`study-page.html` is the content of the page at https://sites.swansea.ac.uk/homepulse/ (one Custom HTML block). It is
made from `switch/index.html` by `make_campuspress.py`, so the CampusPress page looks and works like
https://mehraban.uk/switch/, without the thin bar at the top. Its links into the app (Join, Sign in) and the
research-team sign-in go to the website, and its pictures come from the CampusPress media library.

    python campuspress/make_campuspress.py switch/index.html <icon url> campuspress/study-page.html \
        --img=hamidreza-eskandari.jpg=<url> --img=mohammad-mehraban.jpg=<url>

This branch is not merged into `main`, so the website is unchanged by it.
