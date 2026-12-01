import PropTypes from "prop-types";
import { useMemo, useState } from "react";
import BlueButtonComponent from "../../../../components/UX/buttons/BlueButton";
import GrayButtonComponent from "../../../../components/UX/buttons/GrayButton";
import EmptyState from "../../../../components/UX/emptyState/EmptyState";
import Input from "../../../../components/UX/inputs/Input";
import Label from "../../../../components/UX/inputs/Label";
import ModalUX from "../../../../components/UX/modal/ModalUX";
import "../../../../styles/global/actionForm.css";
import "../providerDocuments.css";
import { fetchSignedDocumentUrl } from "../utils/signedDocument";
import {
  documentTypeCounts,
  documentViewMode,
  filterProviderDocuments,
  normalizeProviderDocument,
  sortProviderDocuments,
} from "../utils/providerDocuments";

const MODAL_WIDTH = 720;
// Wider only while a document is on screen: a page of a scanned invoice at
// 720px is unreadable, and the list does not need the room.
const VIEWER_WIDTH = 1040;

/**
 * Everything filed against one supplier.
 *
 * The list was an unfiltered `<List>` of every document, and each row showed
 * the title, "Uploaded: {date}" and a size. Three things were wrong with that:
 *
 *  - The date was always "Unknown". The upload sends `uploadedAt`; this read
 *    `doc.uploadDate`.
 *  - The type was never shown, so a receipt and an invoice looked identical —
 *    the one distinction the upload form asks about.
 *  - There was no way to open anything. Documents were write-only.
 *
 * A supplier is kept for years and accumulates an invoice at a time, so the
 * list is filterable by type, searchable, and sorted newest-first. The sort
 * state is owned here now; it used to be lifted into the page for no reason and
 * `sortDocuments` was passed down as a function.
 */
const HistoryDocumentProvider = ({
  openDocumentHistory,
  setOpenDocumentHistory,
  selectedProvider,
  onUploadDocument,
  lead,
}) => {
  const [typeFilter, setTypeFilter] = useState(null);
  const [term, setTerm] = useState("");
  const [order, setOrder] = useState("desc");
  // The document being read, or null for the list. One modal, two views: a
  // modal opened from inside another modal buries the close buttons.
  const [viewing, setViewing] = useState(null);
  // The signed link for it, or the reason there is none. The address on the
  // record is not openable -- the bucket is private, and pointing a frame at
  // it answers AWS's AccessDenied -- so the server signs one per opening.
  const [signed, setSigned] = useState({ status: "idle", url: null, error: null });

  const openDocument = async (doc) => {
    setViewing(doc);
    setSigned({ status: "loading", url: null, error: null });
    try {
      const url = await fetchSignedDocumentUrl(doc.url);
      setSigned({ status: "ready", url, error: null });
    } catch (error) {
      setSigned({ status: "failed", url: null, error: error?.message ?? "" });
    }
  };

  const documents = useMemo(
    () =>
      (Array.isArray(selectedProvider?.documents)
        ? selectedProvider.documents
        : []
      )
        .map(normalizeProviderDocument)
        .map((doc) => ({ ...doc, mode: documentViewMode(doc.url) })),
    [selectedProvider]
  );

  const chips = useMemo(() => documentTypeCounts(documents), [documents]);
  const visible = useMemo(
    () => sortProviderDocuments(filterProviderDocuments(documents, { type: typeFilter, term }), order),
    [documents, typeFilter, term, order]
  );

  const close = () => {
    setTypeFilter(null);
    setTerm("");
    setViewing(null);
    setSigned({ status: "idle", url: null, error: null });
    setOpenDocumentHistory(false);
  };

  const noneAtAll = documents.length === 0;
  const narrowed = Boolean(typeFilter) || Boolean(term.trim());

  const titleRender = () => (
    <div className="action-form__header">
      <h2 className="action-form__title">
        {selectedProvider?.companyName ?? "Supplier"} — documents
      </h2>
      <p className="action-form__lead">
        {lead ??
          (noneAtAll
            ? "Nothing filed yet."
            : `${documents.length} document${documents.length === 1 ? "" : "s"} on record.`)}
      </p>
    </div>
  );

  const bodyModal = () => (
    <div className="action-form">
      {noneAtAll ? (
        <EmptyState
          icon="tabler:file-off"
          title="No documents filed yet"
          description="Receipts, invoices and contracts you file against this supplier appear here, newest first."
          compact
        />
      ) : (
        <>
          <div className="provider-docs__controls">
            <div className="provider-docs__chips">
              <button
                type="button"
                className={`provider-docs__chip${!typeFilter ? " is-active" : ""}`}
                onClick={() => setTypeFilter(null)}
              >
                All <span>{documents.length}</span>
              </button>
              {chips.map((chip) => (
                <button
                  key={chip.id || "unspecified"}
                  type="button"
                  className={`provider-docs__chip${typeFilter === chip.id ? " is-active" : ""}`}
                  onClick={() => setTypeFilter(chip.id)}
                >
                  {chip.label} <span>{chip.count}</span>
                </button>
              ))}
            </div>

            <div className="provider-docs__search">
              <Label htmlFor="provider-docs-search">Search</Label>
              <Input
                id="provider-docs-search"
                value={term}
                onChange={(domEvent) => setTerm(domEvent.target.value)}
                placeholder="Title or type"
              />
            </div>

            <GrayButtonComponent
              size="sm"
              title={order === "desc" ? "Newest first" : "Oldest first"}
              buttonType="button"
              func={() => setOrder((current) => (current === "desc" ? "asc" : "desc"))}
            />
          </div>

          {visible.length === 0 ? (
            <EmptyState
              icon="tabler:filter-off"
              title="Nothing matches that"
              description="No document on this supplier matches the filter. Clear it to see the rest."
              compact
            />
          ) : (
            <ul className="provider-docs__list action-form__scroll">
              {visible.map((doc) => (
                <li className="provider-docs__row" key={doc.key}>
                  <div className="provider-docs__main">
                    <p className="provider-docs__title">{doc.title}</p>
                    <p className="provider-docs__meta">
                      {doc.uploadedAtLabel}
                      {doc.sizeLabel ? ` · ${doc.sizeLabel}` : ""}
                    </p>
                  </div>
                  <span
                    className={`provider-docs__type provider-docs__type--${doc.type || "unspecified"}`}
                  >
                    {doc.typeLabel}
                  </span>
                  {doc.mode === "embed" ? (
                    <button
                      type="button"
                      className="provider-docs__open"
                      onClick={() => openDocument(doc)}
                    >
                      Open
                    </button>
                  ) : doc.mode === "external" ? (
                    /* Not on the documents bucket, so the policy would block a
                       frame. The new tab is the honest fallback, not a default. */
                    <a
                      className="provider-docs__open"
                      href={doc.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open
                    </a>
                  ) : (
                    /* No download route exists for a provider document, so this
                       is only possible when the record itself carries a URL. */
                    <span className="provider-docs__unavailable">Stored</span>
                  )}
                </li>
              ))}
            </ul>
          )}

          {narrowed && (
            <p className="action-form__step-note">
              Showing {visible.length} of {documents.length}.
            </p>
          )}
        </>
      )}

      <div className="action-form__footer">
        <p className="action-form__consequence">
          Filed documents stay on this supplier&apos;s record.
        </p>
        <GrayButtonComponent title="Close" buttonType="button" func={close} />
        {typeof onUploadDocument === "function" && (
          <BlueButtonComponent
            title={noneAtAll ? "File a document" : "File another"}
            buttonType="button"
            func={() => onUploadDocument(selectedProvider)}
          />
        )}
      </div>
    </div>
  );

  /**
   * The document itself, framed.
   *
   * It stays inside the app on purpose. A new tab lands on the storage host,
   * and a signed link the host does not accept answers with S3's own XML
   * error on a blank page — no title, no way back, and nothing saying which
   * document it was. Here a document that does not appear has its title above
   * it and a sentence underneath saying what to try.
   *
   * The note is permanent rather than conditional: a cross-origin frame does
   * not tell the page whether it loaded, so promising to detect the failure
   * would be a promise we cannot keep. Saying so once, quietly, is honest and
   * costs the reader nothing.
   */
  const viewerBody = () => (
    <div className="provider-docs__viewer">
      {signed.status === "ready" ? (
        <iframe className="provider-docs__frame" src={signed.url} title={viewing.title} />
      ) : (
        <div className="provider-docs__frame provider-docs__frame--message">
          {signed.status === "loading"
            ? "Opening the document…"
            : `That document could not be opened. ${signed.error}`.trim()}
        </div>
      )}
      <p className="provider-docs__viewer-note">
        {signed.status === "ready" ? (
          <>
            A link to a stored document expires. If this one stops showing,
            close it and open it again for a fresh link.{" "}
            <a href={signed.url} target="_blank" rel="noopener noreferrer">
              Open in a new tab
            </a>
          </>
        ) : (
          "The address on the record is not a link anyone can open: the server signs one each time a document is opened."
        )}
      </p>
    </div>
  );

  const viewerTitle = () => (
    <div className="provider-docs__viewer-head">
      <GrayButtonComponent
        size="sm"
        title="Back to documents"
        buttonType="button"
        func={() => {
          setViewing(null);
          setSigned({ status: "idle", url: null, error: null });
        }}
      />
      <div>
        <p className="provider-docs__title">{viewing.title}</p>
        <p className="provider-docs__meta">
          {viewing.typeLabel}
          {viewing.uploadedAtLabel ? ` · ${viewing.uploadedAtLabel}` : ""}
        </p>
      </div>
    </div>
  );

  return (
    <ModalUX
      title={viewing ? viewerTitle() : titleRender()}
      body={viewing ? viewerBody() : bodyModal()}
      openDialog={openDocumentHistory}
      closeModal={close}
      width={viewing ? VIEWER_WIDTH : MODAL_WIDTH}
    />
  );
};

HistoryDocumentProvider.propTypes = {
  openDocumentHistory: PropTypes.bool,
  setOpenDocumentHistory: PropTypes.func.isRequired,
  selectedProvider: PropTypes.object,
  onUploadDocument: PropTypes.func,
  lead: PropTypes.string,
};

export default HistoryDocumentProvider;
