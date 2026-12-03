import { Grid, Typography } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link } from "react-router-dom";
import { devitrakApi } from "../../api/devitrakApi";
import MonthlyBars from "../../components/UX/chart/MonthlyBars";
import { eventsPerMonth } from "./utils/eventsPerMonth";
import { fetchEventsList } from "./utils/eventsListQuery";
import DevitrakLoading from "../../components/animation/DevitrakLoading";
import { RotateCw } from "lucide-react";
import BlueButtonComponent from "../../components/UX/buttons/BlueButton";
import GrayButtonComponent from "../../components/UX/buttons/GrayButton";
import EventsCarousel from "../../components/UX/carousel/EventsCarousel";
import Chip from "../../components/UX/Chip/Chip";
import { findEventManager } from "../inventory/utils/warehouseManagerUtils";
import { onAddCompanyAccountStripe } from "../../store/slices/adminSlice";
import {
  onResetEventInfo
} from "../../store/slices/eventSlice";
import CenteringGrid from "../../styles/global/CenteringGrid";
import { Subtitle } from "../../styles/global/Subtitle";
import { TextFontSize20LineHeight30 } from "../../styles/global/TextFontSize20HeightLine30";
import { TextFontSize30LineHeight38 } from "../../styles/global/TextFontSize30LineHeight38";
import { isNotAssistant } from "../../config/roles";
import { useEventHook } from "./hook/useEventHook";
import useDraftEventActions from "./hook/useDraftEventActions";
import PageSpinner from "../../components/utils/PageSpinner";
const CardEventDisplay = lazy(() => import("./components/CardEventDisplay"));
const PastEventsTable = lazy(() => import("./components/PastEventsTable"));
const DraftEventsTable = lazy(() => import("./components/DraftEventsTable"));
const BannerMsg = lazy(() => import("./utils/BannerMsg"));
const BannerNoEventStaffOnly = lazy(() =>
  import("../../components/utils/BannerNoEventStaffOnly")
);
const MainPage = () => {
  const [searchEvent, setSearchEvent] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const { user } = useSelector((state) => state.admin);
  const dispatch = useDispatch();
  // Who is in charge of the company's events, so everyone on this page can see
  // it — the same pill the inventory page shows for the warehouse manager.
  // Read off the roster already in Redux, reduced in useMemo so the random
  // pick holds for the life of the mount.
  const employees = user?.companyData?.employees;
  const eventManager = useMemo(() => findEventManager(employees), [employees]);
  const eventManagerPill = eventManager ? (
    <Chip size="small" color="info" label={`Event manager: ${eventManager.name}`} />
  ) : null;
  // eventList derives from the query cache (not local state): revisits render
  // the cached list instantly while the refetch runs in the background —
  // gating the page on isRefetching swapped content back to a spinner on
  // every navigation, which read as a flicker mid page-transition.
  // fetchEventsList reads the list past the server's cache, so an event
  // created a moment ago is there on the way back to this page, and the
  // Refresh button below shows changes made elsewhere without a page reload.
  const {
    isLoading,
    isFetching,
    refetch: refetchEvents,
    data: eventsData,
  } = useQuery({
    queryKey: ["events"],
    queryFn: () => fetchEventsList(devitrakApi, user.company),
    enabled: !!user.companyData.id,
  });
  const refreshButton = (
    <GrayButtonComponent
      title="Refresh"
      iconLeading={<RotateCw size={16} />}
      func={() => refetchEvents()}
      loadingState={isFetching}
      disabled={isFetching}
    />
  );
  const eventList = eventsData?.data?.list ?? [];
  // Arithmetic over the list already in hand: this page fetches every event
  // for the company in one request and does not paginate, so the chart costs
  // no request and counts all of them rather than a page.
  const monthlyEvents = eventsPerMonth(eventList);
  const companyAccountStripeQuery = useQuery({
    queryKey: ["stripe_company_account"],
    queryFn: () =>
      devitrakApi.post(`/stripe/company-account-stripe`, {
        company: user.companyData.company_name,
      }),
    refetchOnMount: false,
  });

  const {
    dataToBeRenderedInLiveSection,
    dataToBeRenderedInUpcomingSection,
    renderingDataBasedOnStaffAndActiveEvent,
    checkActiveEventsToRemoveDuplicates,
    draftEvents,
  } = useEventHook({
    eventList,
    searchValue: searchEvent,
  });
  const draftActions = useDraftEventActions();
  if (isLoading) {
    return <PageSpinner />;
  }
  const liveEvents = dataToBeRenderedInLiveSection();
  const upcomingEvents = dataToBeRenderedInUpcomingSection();
  // Preserves the redux dispatch side-effect and yields the full ordered list.
  const allRelevantEvents = renderingDataBasedOnStaffAndActiveEvent();
  const pastEventsCount = allRelevantEvents.length - liveEvents.length - upcomingEvents.length;
  const showLive = statusFilter === "all" || statusFilter === "live";
  const showUpcoming = statusFilter === "all" || statusFilter === "upcoming";
  const showPast = statusFilter === "all" || statusFilter === "past";
  const showDrafts = statusFilter === "all" || statusFilter === "draft";
  const noActiveEvents = liveEvents.length === 0 && upcomingEvents.length === 0;

  const statusFilters = [
    { key: "all", label: "All" },
    { key: "live", label: "Live" },
    { key: "upcoming", label: "Upcoming" },
    { key: "past", label: "Past" },
    { key: "draft", label: "Drafts" },
  ];
  const pillStyle = {
  border: "none",
  background: "transparent",
  borderRadius: "var(--radius-sm, 6px)",
  padding: "8px 12px",
  fontSize: "14px",
  lineHeight: "20px",
  color: "var(--gray-500, #777b73)",
  fontWeight: 600,
  cursor: "pointer",
  whiteSpace: "nowrap",
  textDecoration: "none",
  display: "inline-flex",
  alignItems: "center",
  transition: "background 0.12s ease, color 0.12s ease, box-shadow 0.12s ease",
};
  const pillActiveStyle = {
  background: "var(--base-white, #fff)",
  color: "var(--gray-700, #484d47)",
  boxShadow: "var(--shadow-sm)",
};
  const sectionHeaderStyle = {
    ...TextFontSize20LineHeight30,
    textAlign: "left",
    width: "100%",
    fontWeight: 600,
    color: "var(--gray-700, #344054)",
  };
  return (
    <Suspense
      fallback={
        <div style={CenteringGrid}>
          <DevitrakLoading />
        </div>
      }
    >
      <Grid
        alignSelf={"flex-start"}
        style={{
          padding: "px",
          display: "flex",
          flexDirection: "row",
          justifyContent: "center",
          alignItems: "center",
        }}
        container
      >
        <Grid
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
          container
        >
          <Grid
            sx={{
              display: { xs: "flex", sm: "flex", md: "none", lg: "none" },
            }}
            textAlign={"center"}
            justifyContent={"center"}
            alignItems={"center"}
            flexDirection={"column"}
            margin={"0.5rem auto 0"}
            gap={1}
            marginY={2}
            item
            xs={12}
            sm={12}
            md={12}
            lg={12}
          >
            {eventManagerPill}
            {refreshButton}
            {/* /event/new_subscription */}
            <Link
              to="/create-event-page/event-detail"
              style={{
                width: "100%",
              }}
            >
              <BlueButtonComponent
                title={"Add new event"}
                func={() =>
                  dispatch(
                    dispatch(
                      onAddCompanyAccountStripe(
                        companyAccountStripeQuery.data.data
                          .companyAccountStripeFound
                      )
                    )
                  )
                }
                // icon={<WhiteCirclePlusIcon />}
                styles={{ width: "100%" }}
              />
            </Link>
          </Grid>
          <Grid
            sx={{
              display: { xs: "none", sm: "none", md: "flex", lg: "flex" },
            }}
            justifyContent={"space-between"}
            alignItems={"center"}
            item
            xs={12}
            sm={12}
            md={12}
            lg={12}
          >
            {/* A column, so the event-manager pill sits under the title, as the
                warehouse-manager pill does on the inventory page. */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                gap: "8px",
              }}
            >
              <Typography
                style={{ ...TextFontSize30LineHeight38, textAlign: "left" }}
              >
                Events
              </Typography>
              {eventManagerPill}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            {refreshButton}
            {/* /event/new_subscription */}
            <Link to="/create-event-page/event-detail">
              {" "}
              <BlueButtonComponent
                title={"Add new event"}
                func={() => {
                  dispatch(
                    onAddCompanyAccountStripe(
                      companyAccountStripeQuery.data.data
                        .companyAccountStripeFound
                    )
                  )
                  dispatch(onResetEventInfo())
                }}
                // icon={<WhiteCirclePlusIcon />}
                styles={{ width: "100%" }}
              />
            </Link>
            </div>
          </Grid>
        </Grid>
        <Grid marginY={2} item xs={12} sm={12} md={12} lg={12}>
          <section
            aria-label="Events per month, last twelve months"
            style={{
              border: "1px solid var(--gray-200, #ddded6)",
              borderRadius: "var(--radius-md, 8px)",
              background: "var(--base-white, #fff)",
              padding: "16px 16px 8px",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
                flexWrap: "wrap",
                gap: "8px",
              }}
            >
              <h2
                style={{
                  margin: 0,
                  fontSize: "0.9375rem",
                  fontWeight: 600,
                  color: "var(--gray-900, #171d1a)",
                }}
              >
                Events per month
              </h2>
              <span style={{ fontSize: "0.8125rem", color: "var(--gray-500, #777b73)" }}>
                {`${monthlyEvents[0].label} ${monthlyEvents[0].year} — ${
                  monthlyEvents[monthlyEvents.length - 1].label
                } ${monthlyEvents[monthlyEvents.length - 1].year}`}
              </span>
            </div>
            <MonthlyBars buckets={monthlyEvents} />
          </section>
        </Grid>
        <Grid
          marginY={2}
          display={"flex"}
          justifyContent={"space-between"}
          alignItems={"center"}
          flexWrap={"wrap"}
          gap={1}
          container
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "2px",
              border: "1px solid var(--gray-200, #ddded6)",
              borderRadius: "var(--radius-md, 8px)",
              padding: "4px",
              backgroundColor: "var(--gray-50, #f7f7f4)",
              width: "fit-content",
            }}
          >
            {statusFilters.map((filter) => (
              <button
                key={`event-status-${filter.key}`}
                onClick={() => setStatusFilter(filter.key)}
                style={{
                  ...pillStyle,
                  ...(statusFilter === filter.key ? pillActiveStyle : {}),
                }}
              >
                {filter.label}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={searchEvent}
            onChange={(e) => setSearchEvent(e.target.value)}
            placeholder="Search events"
            style={{
              flex: "1 1 200px",
              maxWidth: "280px",
              height: "40px",
              padding: "0 14px",
              border: "1px solid #D0D5DD",
              borderRadius: "8px",
              fontSize: "14px",
              fontFamily: "Inter",
              color: "var(--gray-700, #344054)",
              outline: "none",
            }}
          />
        </Grid>

        {draftActions.contextHolder}
        {/* Setup started and never finished (meeting 2026-09-29 `38:42`).
            These used to be listed in Past as "Closed". */}
        {showDrafts && draftEvents.length > 0 && (
          <>
            <Grid marginY={2} container>
              <Grid item xs={12}>
                <Typography style={sectionHeaderStyle}>Drafts</Typography>
                <Typography style={{ ...Subtitle, textAlign: "left", width: "100%" }}>
                  Events you started setting up and did not finish. Continue where you left
                  off, or delete them.
                </Typography>
              </Grid>
            </Grid>
            <Grid marginY={1} display={"flex"} container>
              <Grid style={CenteringGrid} item xs={12}>
                <DraftEventsTable
                  drafts={draftEvents}
                  onResume={draftActions.resume}
                  onDelete={draftActions.remove}
                  canResume={draftActions.canResume}
                  canDelete={draftActions.canDelete}
                  busyId={draftActions.busyId}
                />
              </Grid>
            </Grid>
          </>
        )}

        {showLive && liveEvents.length > 0 && (
          <>
            <Grid marginY={2} container>
              <Grid item xs={12}>
                <Typography style={sectionHeaderStyle}>Live now</Typography>
                <Typography
                  style={{ ...Subtitle, textAlign: "left", width: "100%" }}
                >
                  Events happening right now.
                </Typography>
              </Grid>
            </Grid>
            <Grid marginY={1} container>
              <Grid item xs={12}>
                <EventsCarousel
                  items={liveEvents}
                  renderItem={(event) => <CardEventDisplay props={event} />}
                />
              </Grid>
            </Grid>
          </>
        )}

        {showUpcoming && (
          <>
            <Grid marginY={2} container>
              <Grid item xs={12}>
                <Typography style={sectionHeaderStyle}>Upcoming</Typography>
                <Typography
                  style={{ ...Subtitle, textAlign: "left", width: "100%" }}
                >
                  Scheduled events that have not started yet.
                </Typography>
              </Grid>
            </Grid>
            <Grid marginY={1} container>
              {upcomingEvents.length > 0 ? (
                <Grid item xs={12}>
                  <EventsCarousel
                    items={upcomingEvents}
                    renderItem={(event) => <CardEventDisplay props={event} />}
                  />
                </Grid>
              ) : noActiveEvents ? (
                <>
                  {isNotAssistant(user.roleType) ? (
                    <BannerMsg />
                  ) : (
                    <BannerNoEventStaffOnly
                      props={{
                        title: "No event",
                        message:
                          "There is not active events where you are assigned as staff member.",
                      }}
                    />
                  )}
                </>
              ) : (
                <Grid item xs={12}>
                  <Typography
                    style={{ ...Subtitle, textAlign: "left", width: "100%" }}
                  >
                    No upcoming events.
                  </Typography>
                </Grid>
              )}
            </Grid>
          </>
        )}

        {showPast && pastEventsCount > 0 && (
          <>
            <Grid marginY={2} container>
              <Grid item xs={12}>
                <Typography style={sectionHeaderStyle}>Past events</Typography>
                <Typography
                  style={{ ...Subtitle, textAlign: "left", width: "100%" }}
                >
                  Here are all the past events that have now concluded.
                </Typography>
              </Grid>
            </Grid>
            <Grid marginY={1} display={"flex"} container>
              <Grid style={CenteringGrid} item xs={12} sm={12} md={12} lg={12}>
                <PastEventsTable
                  events={checkActiveEventsToRemoveDuplicates().reverse()}
                />
              </Grid>
            </Grid>
          </>
        )}

        {((statusFilter === "live" && liveEvents.length === 0) ||
          (statusFilter === "past" && pastEventsCount === 0) ||
          (statusFilter === "draft" && draftEvents.length === 0)) && (
          <Grid marginY={3} container>
            <Grid item xs={12}>
              <Typography
                style={{ ...Subtitle, textAlign: "left", width: "100%" }}
              >
                {statusFilter === "live"
                  ? "No events are live right now."
                  : statusFilter === "draft"
                  ? "No drafts. Every event you started has been set up."
                  : "No past events yet."}
              </Typography>
            </Grid>
          </Grid>
        )}
      </Grid>
    </Suspense>
  );
}
// };

export default MainPage;
