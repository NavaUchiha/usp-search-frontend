import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import CssBaseline from "@mui/material/CssBaseline";
import ClearTwoToneIcon from "@mui/icons-material/ClearTwoTone";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import InputAdornment from "@mui/material/InputAdornment";
import TextField from "@mui/material/TextField";
import ArticleCard from "./ArticleCard";
import Link from "@mui/material/Link";
import "./SearchComponent.css";
import React, { useState, useEffect, useRef } from "react";
import {
  Alert,
  Typography,
  Box,
  Stack,
  Container,
  Fab,
  Toolbar,
  Skeleton,
  Snackbar,
  useMediaQuery,
  FormControl,
  FormLabel,
  RadioGroup,
  Radio,
  FormControlLabel,
  Pagination,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Checkbox,
  FormGroup,
} from "@mui/material";
import Masonry from "@mui/lab/Masonry";

// Runtime-configurable API base + URL style. Host (PHP template or nginx
// envsubst) sets BEFORE this bundle loads:
//   window.APP_CONFIG = { apiBase: "...", apiStyle: "query" | "path" }
//
// The SAME bundle supports two integration shapes:
//   "query" (DEFAULT): `${apiBase}?query=<text>[&mode=poetry|&mode=semantic]`
//       For the PHP proxy (search_api_proxy.php), which reads $_GET['query'].
//       Default so existing prod deployments that set only `apiBase` keep
//       working without change.
//   "path": `${apiBase}/searchTemplate/<text>`, `/searchPoetry/<text>`,
//       `/searchSemantic/<text>`. For the same-origin nginx (search-ui) that
//       reverse-proxies those paths to Spring Boot, and for hitting Spring
//       Boot directly. Use apiBase="." (or "") for same-origin.
const API_BASE =
  (typeof window !== "undefined" && window.APP_CONFIG && window.APP_CONFIG.apiBase) ||
  "http://localhost:8080";
const API_STYLE =
  (typeof window !== "undefined" && window.APP_CONFIG && window.APP_CONFIG.apiStyle) ||
  "query";

// Map a logical search mode to its Spring endpoint / proxy flag.
//   "normal"   -> lexical search      (/searchTemplate)
//   "semantic" -> kNN vector search   (/searchSemantic; needs embed-service)
//   "poetry"   -> BhaktiGanga search  (/searchPoetry)
const MODE_PATH = { normal: "searchTemplate", semantic: "searchSemantic", poetry: "searchPoetry" };

// Cards shown per page. Pagination is purely client-side: the backend returns
// one fixed window of results per search, and we slice it here rather than
// re-fetching, so paging costs no network round-trip and needs no API change.
// 12 divides evenly by every Masonry column count (xs:1, sm:2, md:3), so no
// page ends with a ragged final column at any viewport width.
const PAGE_SIZE = 12;

// The index stores the monolith's language CODE (tblLanguage.languageCode),
// not its name -- e.g. "ENG", not "English". Filtering keys off the raw stored
// value; only the label is mapped, and anything unrecognised falls through to
// the raw code so a new language still renders something sensible.
const LANGUAGE_LABELS = {
  ENG: "English",
  HIN: "Hindi",
  TAM: "Tamil",
  MAM: "Malayalam",
  TEL: "Telugu",
};
const languageLabel = (code) => LANGUAGE_LABELS[code] || code;

// Build the search URL for the configured style. Trailing slashes on apiBase
// are normalized so ".", "", "http://host:8080" and "http://host:8080/" all
// behave.
function buildSearchUrl(searchText, mode) {
  const text = encodeURIComponent(searchText.trim());
  if (API_STYLE === "query") {
    const modeParam = mode === "normal" ? "" : `&mode=${mode}`;
    return `${API_BASE}?query=${text}${modeParam}`;
  }
  const base = API_BASE.replace(/\/+$/, "");
  return `${base}/${MODE_PATH[mode] || MODE_PATH.normal}/${text}`;
}

function SearchComponent() {
  const [searchText, setSearchText] = React.useState("");
  const [listOfWrappedArticles, setListOfWrappedArticles] = useState([]);
  const [error, setError] = React.useState(null);
  // "normal" | "semantic" | "poetry"
  const [searchMode, setSearchMode] = useState("normal");
  // true from the moment a request is sent until the response lands — drives
  // the MUI Skeleton placeholders shown in place of the (not-yet-arrived) cards.
  const [loading, setLoading] = useState(false);
  // 1-based current page of the already-fetched results.
  const [page, setPage] = useState(1);
  // Total documents Elasticsearch matched, which can exceed how many were
  // actually returned. Surfaced in the summary line so the cap is visible.
  const [totalHits, setTotalHits] = useState(0);
  // Scroll anchor for the results area (see handlePageChange).
  const resultsRef = useRef(null);
  // Languages the user has opted into, from Advanced settings. An EMPTY
  // array means "All" -- one piece of state instead of a boolean plus a
  // list that could contradict each other.
  const [selectedLanguages, setSelectedLanguages] = useState([]);

  const onSearchTextChangeHandler = (event) => {
    setSearchText(event.target.value);
  };

  const onSearchClickHandler = (event) => {
    event.preventDefault();
    setError(null);
    if (
      searchText === undefined ||
      searchText === "" ||
      searchText === null ||
      searchText.trim() === ""
    ) {
      setError("Please enter search query");
      setListOfWrappedArticles([]);
      setTotalHits(0);
      setPage(1);
      return;
    }
    setListOfWrappedArticles([]);
    setTotalHits(0);
    setPage(1);
    fetchResults(searchMode);
    setError(null);
  };

  const handleClearSearchText = (event) => {
    setSearchText("");
  };

  const onSearchKeyDownHandler = (event) => {
    event.preventDefault();
    if (event.key === "Enter") {
      console.log("enter");
    }
  };

  const fetchResults = async (mode) => {
    try {
      setError(null);
      setLoading(true);
      // URL shape depends on APP_CONFIG.apiStyle (query for the PHP proxy,
      // path for the same-origin nginx / direct Spring). See buildSearchUrl.
      const searchUrl = buildSearchUrl(searchText, mode);
      const response = await fetch(searchUrl);
      const data = await response.json();

      if (!response.ok) {
        if (data.status === 400) {
          setError("No Articles Found. Please modify search query");
        } else {
          setError(
            "Something went wrong. Please try again later or change search query."
          );
        }
        setListOfWrappedArticles([]);
        setTotalHits(0);
        setPage(1);
        return;
      }
      setListOfWrappedArticles(data["listOfWrappedArticles"]);
      setTotalHits(
        typeof data["totalHits"] === "number"
          ? data["totalHits"]
          : (data["listOfWrappedArticles"] || []).length
      );
      setPage(1);
    } catch (err) {
      setError("Server is unreachable. Please contact administrator.");
      setListOfWrappedArticles([]);
      setTotalHits(0);
      setPage(1);
    } finally {
      // Always clear loading — success or failure — so skeletons never stick.
      setLoading(false);
    }
  };
  // Legacy mapper for the PHP-served BhaktiGanga endpoint — preserved for reference.
  // const mapBhakthiGangaESResponseToArticles = (esResponse) => {
  //   if (!esResponse) return [];
  //   const toArticle = (item) => ({
  //     masterId: item?._id ?? null,
  //     bhakthiGangaId: item?._source?.id ?? null,
  //     article: { title: item?._source?.title ?? null },
  //     score: item?._score ?? 0,
  //     highlight: item?.highlight?.lyrics ?? item?.highlight?.trackname ?? [],
  //   });
  //   const lyricsArticles = Array.isArray(esResponse.lyricsData)
  //     ? esResponse.lyricsData.map(toArticle)
  //     : [];
  //   const trackArticles = Array.isArray(esResponse.trackData)
  //     ? esResponse.trackData.map(toArticle)
  //     : [];
  //   return [...lyricsArticles, ...trackArticles];
  // };

  // Language facets built from the results actually returned rather than a
  // hardcoded list. So a checkbox can never yield zero results, no extra
  // endpoint is needed, and whatever the index stores is exactly what the user
  // sees -- no assumption about the stored spelling of a language name.
  const languageFacets = React.useMemo(() => {
    const counts = new Map();
    listOfWrappedArticles.forEach((wrapped) => {
      const language =
        (wrapped.article && wrapped.article.language) || "Unspecified";
      counts.set(language, (counts.get(language) || 0) + 1);
    });
    return Array.from(counts, ([language, count]) => ({ language, count })).sort(
      (a, b) => b.count - a.count || a.language.localeCompare(b.language)
    );
  }, [listOfWrappedArticles]);

  const availableLanguages = languageFacets.map((facet) => facet.language);
  // Selections that no longer exist in the current result set are dropped here
  // rather than in an effect (same approach as the page clamp below), so a
  // sticky filter carried over from a previous search cannot leave the user
  // looking at a permanently empty grid. It also makes an empty filtered set
  // impossible: every selectable language has at least one result by
  // construction.
  const effectiveSelection = selectedLanguages.filter((language) =>
    availableLanguages.includes(language)
  );
  const isAllSelected = effectiveSelection.length === 0;
  const filteredArticles = isAllSelected
    ? listOfWrappedArticles
    : listOfWrappedArticles.filter((wrapped) =>
        effectiveSelection.includes(
          (wrapped.article && wrapped.article.language) || "Unspecified"
        )
      );

  // Paging runs over the FILTERED set, so narrowing the language re-chunks the
  // pager instead of leaving gaps on later pages.
  const fetchedCount = listOfWrappedArticles.length;
  const filteredCount = filteredArticles.length;
  const pageCount = Math.max(1, Math.ceil(filteredCount / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageStart = (safePage - 1) * PAGE_SIZE;
  const visibleArticles = filteredArticles.slice(
    pageStart,
    pageStart + PAGE_SIZE
  );

  const handleSelectAllLanguages = () => {
    setSelectedLanguages([]);
    setPage(1);
  };

  const handleToggleLanguage = (language) => {
    setSelectedLanguages((prev) =>
      prev.includes(language)
        ? prev.filter((entry) => entry !== language)
        : [...prev, language]
    );
    // Any filter change invalidates the current page offset.
    setPage(1);
  };

  const handlePageChange = (event, value) => {
    setPage(value);
    // Masonry recomputes column heights on every page change, so without this
    // the viewport can be left mid-grid looking at an unrelated row.
    if (resultsRef.current) {
      resultsRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <React.Fragment>
      <CssBaseline />
      <Container sx={{}}>
        <Stack
          id="mainStack"
          sx={{ mb: "2%" }}
          direction={"column"}
          justifyContent="center"
        >
          <Stack id="stackOne" justifyContent={"center"} direction={"column"}>
            {window.APP_CONFIG && window.APP_CONFIG.heroImage && (
              <div id="lordDattaImage">
                <img
                  src={window.APP_CONFIG.heroImage}
                  alt=""
                  style={{ maxWidth: "100%", height: "auto" }}
                />
              </div>
            )}

            <Box fullwidth="true">
              <Link
                href="https://www.universal-spirituality.org/"
                target="_blank"
                rel="noopener"
                underline="hover"
              >
                {"Universal-Spirituality"}
              </Link>
            </Box>
          </Stack>
          <Stack
            component="form"
            id="stackTwo"
            sx={{ my: "1%" }}
            direction={"column"}
          >
            <TextField
              id="search-text-field"
              label="Search..."
              variant="outlined"
              value={searchText}
              onChange={onSearchTextChangeHandler}
              inputProps={{ maxLength: 50 }}
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton
                      aria-label="toggle password visibility"
                      onClick={handleClearSearchText}
                      edge="end"
                    >
                      <ClearTwoToneIcon />
                    </IconButton>
                  </InputAdornment>
                ),
              }}
            />
            <Button
              type="submit"
              variant="contained"
              onClick={onSearchClickHandler}
            >
              Search
            </Button>
            <FormControl sx={{ alignSelf: "flex-end", marginRight: 0 }}>
              <FormLabel id="search-mode-label">Search mode</FormLabel>
              <RadioGroup
                row
                aria-labelledby="search-mode-label"
                value={searchMode}
                onChange={(e) => {
                  setSearchMode(e.target.value);
                  setPage(1);
                }}
              >
                <FormControlLabel value="normal" control={<Radio />} label="Normal" />
                {/* Semantic mode hidden from UI (needs embed-service running).
                    Flow left intact — MODE_PATH/searchSemantic + "semantic"
                    handling remain; re-enable by uncommenting this line. */}
                {/* <FormControlLabel value="semantic" control={<Radio />} label="Semantic" /> */}
                <FormControlLabel value="poetry" control={<Radio />} label="Bhakthi Ganga" />
              </RadioGroup>
            </FormControl>
          </Stack>
        </Stack>
        {!loading && fetchedCount > 0 && (
          <Accordion disableGutters sx={{ mx: "5%", mb: 2 }}>
            <AccordionSummary
              expandIcon={<ExpandMoreIcon />}
              aria-controls="advanced-settings-content"
              id="advanced-settings-header"
            >
              <Typography variant="body2">
                Advanced settings
                {isAllSelected
                  ? ""
                  : ` \u2014 ${effectiveSelection
                      .map(languageLabel)
                      .join(", ")}`}
              </Typography>
            </AccordionSummary>
            <AccordionDetails id="advanced-settings-content">
              <FormControl component="fieldset">
                <FormLabel component="legend">Language</FormLabel>
                <FormGroup>
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={isAllSelected}
                        onChange={handleSelectAllLanguages}
                      />
                    }
                    label={`All (${fetchedCount})`}
                  />
                  {languageFacets.map((facet) => (
                    <FormControlLabel
                      key={facet.language}
                      control={
                        <Checkbox
                          checked={effectiveSelection.includes(facet.language)}
                          onChange={() => handleToggleLanguage(facet.language)}
                        />
                      }
                      label={`${languageLabel(facet.language)} (${facet.count})`}
                    />
                  ))}
                </FormGroup>
              </FormControl>
            </AccordionDetails>
          </Accordion>
        )}
        <Stack
          ref={resultsRef}
          justifyContent="center"
          alignItems="center"
          sx={{ mx: "5%" }}
        >
          {error && <div> {error}</div>}
          {!loading && filteredCount > 0 && (
            <Typography
              variant="body2"
              sx={{ alignSelf: "flex-start", mb: 2, color: "text.secondary" }}
            >
              {`Showing ${pageStart + 1}\u2013${
                pageStart + visibleArticles.length
              } of ${filteredCount}`}
              {isAllSelected ? "" : ` (filtered from ${fetchedCount})`}
              {totalHits > fetchedCount
                ? ` \u00b7 top ${fetchedCount} of ${totalHits} matches`
                : ""}
            </Typography>
          )}
          <Masonry columns={{ xs: 1, sm: 2, md: 3, lg: 3, xl: 3 }} spacing={3}>
            {loading
              ? // Placeholder cards while the request is in flight. Varied
                // heights mimic the masonry layout of real article cards.
                Array.from({ length: 6 }).map((_, i) => (
                  <Box key={`skeleton-${i}`}>
                    <Skeleton
                      variant="rounded"
                      height={40}
                      sx={{ mb: 1 }}
                      animation="wave"
                    />
                    <Skeleton variant="text" animation="wave" />
                    <Skeleton variant="text" animation="wave" />
                    <Skeleton
                      variant="text"
                      width="60%"
                      animation="wave"
                    />
                  </Box>
                ))
              : visibleArticles.map((wrappedArticle) => (
                  <ArticleCard
                    key={wrappedArticle.article.masterId}
                    article={wrappedArticle.article}
                    score={wrappedArticle.score}
                    highlight={wrappedArticle.highlight}
                  />
                ))}
          </Masonry>
          {!loading && pageCount > 1 && (
            <Pagination
              count={pageCount}
              page={safePage}
              onChange={handlePageChange}
              color="primary"
              sx={{ mt: 3 }}
            />
          )}
        </Stack>
      </Container>
    </React.Fragment>
  );
}

export default SearchComponent;
