/* eslint-disable react/prop-types */
import React, { useState } from 'react';

const Section = ({ title, children, className = "" }) => (
  <div className={`mb-8 ${className}`}>
    <h3 className="text-xl font-bold text-gray-800 mb-4 pb-2 border-b border-gray-200">{title}</h3>
    {children}
  </div>
);

const Accordion = ({ title, children, defaultOpen = false }) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  return (
    <div className="border border-gray-200 rounded mb-3">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full px-4 py-3 text-left font-semibold text-gray-800 bg-gray-50 hover:bg-gray-100 flex justify-between items-center"
      >
        {title}
        <span className="text-lg">{isOpen ? '−' : '+'}</span>
      </button>
      {isOpen && <div className="p-4 text-gray-700">{children}</div>}
    </div>
  );
};

const ProposalHeader = ({ title, date, clientName }) => (
  <div className="bg-gradient-to-r from-amber-50 to-yellow-50 p-8 rounded-lg mb-8 border-2 border-amber-200 shadow-sm">
    <div className="flex justify-between items-start mb-6">
      <div>
        <h1 className="text-4xl font-bold text-gray-900 mb-2">{title}</h1>
        <p className="text-gray-600 text-lg">{date}</p>
      </div>
      <div className="text-right">
        <p className="font-bold text-gray-900 text-xl">{clientName || "Client"}</p>
        <p className="text-sm text-gray-600 uppercase tracking-wider">Client</p>
      </div>
    </div>
    <div className="mt-4 border-t border-amber-300 pt-4">
      <p className="text-sm font-semibold text-amber-900">MIIRO Hotels Group & MICE Proposal</p>
    </div>
  </div>
);

const PreviewCard = React.forwardRef(({ solution }, ref) => {
  // Graceful fallback if no solution
  if (!solution) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500">No Proposal Generated Yet</p>
      </div>
    );
  }

  const {
    title = "MIIRO Hotel Proposal",
    date = new Date().toLocaleDateString(),
    hotel_brand_info = {},
    general_group_information = {},
    accommodation = {},
    meeting_and_event_details = {},
    food_and_beverage = {},
    transfers = {},
    payment_terms = {},
    cancellation_and_attrition = {},
    billing_instructions = {},
    legal_clauses = {},
    signatures = {}
  } = solution;

  return (
    <div className="max-w-4xl mx-auto p-6 bg-white shadow-lg rounded-lg" ref={ref}>

      {/* Header Section */}
      <ProposalHeader
        title={title}
        date={date}
        clientName={general_group_information?.client_name}
      />

      {/* Hotel Brand Information */}
      {hotel_brand_info?.brand_overview && (
        <Section title="About MIIRO Hotels">
          <p className="text-gray-700 leading-relaxed mb-4">{hotel_brand_info.brand_overview}</p>
          {hotel_brand_info.locations?.length > 0 && (
            <div>
              <p className="font-semibold text-gray-800 mb-2">Locations:</p>
              <div className="flex flex-wrap gap-2">
                {hotel_brand_info.locations.map((loc, idx) => (
                  <span key={idx} className="px-3 py-1 bg-amber-100 text-amber-900 rounded-full text-sm font-medium">
                    {loc}
                  </span>
                ))}
              </div>
            </div>
          )}
        </Section>
      )}

      {/* General Group Information */}
      {Object.values(general_group_information).some(v => v) && (
        <Accordion title="General Group Information" defaultOpen={true}>
          <div className="space-y-2 text-gray-700">
            {general_group_information?.client_name && (
              <p><strong>Client Name:</strong> {general_group_information.client_name}</p>
            )}
            {general_group_information?.agency_name && (
              <p><strong>Agency Name:</strong> {general_group_information.agency_name}</p>
            )}
            {general_group_information?.group_type && (
              <p><strong>Group Type:</strong> {general_group_information.group_type}</p>
            )}
            {general_group_information?.purpose_of_stay && (
              <p><strong>Purpose:</strong> {general_group_information.purpose_of_stay}</p>
            )}
            {general_group_information?.stay_dates && (
              <p><strong>Dates:</strong> {general_group_information.stay_dates}</p>
            )}
            {general_group_information?.nights && (
              <p><strong>Nights:</strong> {general_group_information.nights}</p>
            )}
            {general_group_information?.pax && (
              <p><strong>Number of Guests:</strong> {general_group_information.pax}</p>
            )}
            {general_group_information?.rooms_required && (
              <p><strong>Rooms Required:</strong> {general_group_information.rooms_required}</p>
            )}
          </div>
        </Accordion>
      )}

      {/* Accommodation */}
      {Object.values(accommodation).some(v => v && (Array.isArray(v) ? v.length > 0 : typeof v === 'string' ? v.length > 0 : Object.values(v).some(vv => vv))) && (
        <Section title="Accommodation">
          {accommodation?.room_block_summary && (
            <p className="text-gray-700 mb-4">{accommodation.room_block_summary}</p>
          )}

          {accommodation?.room_types?.length > 0 && (
            <Accordion title="Room Types">
              <div className="overflow-x-auto">
                <table className="min-w-full text-left border border-gray-300 rounded">
                  <thead className="bg-gray-100 border-b">
                    <tr>
                      <th className="px-4 py-2 text-sm font-semibold text-gray-700">Room Type</th>
                      <th className="px-4 py-2 text-sm font-semibold text-gray-700">Count</th>
                      <th className="px-4 py-2 text-sm font-semibold text-gray-700">Rate</th>
                      <th className="px-4 py-2 text-sm font-semibold text-gray-700">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accommodation.room_types.map((room, idx) => (
                      <tr key={idx} className="border-b hover:bg-gray-50">
                        <td className="px-4 py-2 text-gray-800 font-medium">{room?.type || room}</td>
                        <td className="px-4 py-2 text-gray-600">{room?.count || ''}</td>
                        <td className="px-4 py-2 text-gray-600">{room?.rate || ''}</td>
                        <td className="px-4 py-2 text-gray-800 font-semibold">{room?.total || ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Accordion>
          )}

          {accommodation?.room_inclusions?.length > 0 && (
            <Accordion title="Room Inclusions">
              <ul className="space-y-1 list-disc pl-5">
                {accommodation.room_inclusions.map((item, idx) => (
                  <li key={idx} className="text-gray-700">{item}</li>
                ))}
              </ul>
            </Accordion>
          )}

          {accommodation?.checkin_checkout_policy && Object.values(accommodation.checkin_checkout_policy).some(v => v) && (
            <Accordion title="Check-in / Check-out Policy">
              <div className="space-y-2 text-gray-700">
                {accommodation.checkin_checkout_policy?.standard_checkin && (
                  <p><strong>Standard Check-in:</strong> {accommodation.checkin_checkout_policy.standard_checkin}</p>
                )}
                {accommodation.checkin_checkout_policy?.standard_checkout && (
                  <p><strong>Standard Check-out:</strong> {accommodation.checkin_checkout_policy.standard_checkout}</p>
                )}
                {accommodation.checkin_checkout_policy?.early_checkin_policy && (
                  <p><strong>Early Check-in:</strong> {accommodation.checkin_checkout_policy.early_checkin_policy}</p>
                )}
                {accommodation.checkin_checkout_policy?.late_checkout_policy && (
                  <p><strong>Late Check-out:</strong> {accommodation.checkin_checkout_policy.late_checkout_policy}</p>
                )}
              </div>
            </Accordion>
          )}
        </Section>
      )}

      {/* Meeting and Event Details */}
      {Object.values(meeting_and_event_details).some(v => v && (Array.isArray(v) ? v.length > 0 : v)) && (
        <Section title="Meeting & Event Details">
          {meeting_and_event_details?.summary && (
            <p className="text-gray-700 mb-4">{meeting_and_event_details.summary}</p>
          )}

          {meeting_and_event_details?.venues?.length > 0 && (
            <Accordion title="Venues">
              <ul className="space-y-3">
                {meeting_and_event_details.venues.map((venue, idx) => (
                  <li key={idx} className="p-3 bg-blue-50 border border-blue-200 rounded">
                    {typeof venue === 'string' ? (
                      <span className="text-gray-700">{venue}</span>
                    ) : (
                      <>
                        {venue?.name && <p className="font-semibold text-gray-800">{venue.name}</p>}
                        {venue?.capacity && <p className="text-sm text-gray-600">Capacity: {venue.capacity}</p>}
                        {venue?.setup && <p className="text-sm text-gray-600">Setup: {venue.setup}</p>}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </Accordion>
          )}
        </Section>
      )}

      {/* Food and Beverage */}
      {Object.values(food_and_beverage).some(v => v && (Array.isArray(v) ? v.length > 0 : v)) && (
        <Section title="Food & Beverage">
          {food_and_beverage?.summary && (
            <p className="text-gray-700 mb-4">{food_and_beverage.summary}</p>
          )}

          {food_and_beverage?.restaurants?.length > 0 && (
            <Accordion title="Restaurants">
              <ul className="space-y-2 list-disc pl-5">
                {food_and_beverage.restaurants.map((rest, idx) => (
                  <li key={idx} className="text-gray-700">
                    {typeof rest === 'string' ? (
                      <span>{rest}</span>
                    ) : (
                      <>
                        <strong>{rest.name}</strong>
                        {rest.cuisine && ` – ${rest.cuisine}`}
                        {rest.capacity && ` (${rest.capacity})`}
                        {rest.private_room && ` | Private Room: ${rest.private_room}`}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </Accordion>
          )}

          {food_and_beverage?.group_menus?.length > 0 && (
            <Accordion title="Group Menus">
              <ul className="space-y-2">
                {food_and_beverage.group_menus.map((menu, idx) => (
                  <li key={idx} className="p-3 bg-green-50 border border-green-200 rounded">
                    {typeof menu === 'string' ? (
                      <p className="text-gray-700 text-sm">{menu}</p>
                    ) : (
                      <>
                        <p className="font-semibold">{menu.type}</p>
                        {menu.description && <p className="text-sm text-gray-700">{menu.description}</p>}
                        {menu.duration && (
                          <p className="text-xs text-gray-500">Time: {menu.duration}</p>
                        )}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </Accordion>
          )}

          <div className="space-y-2 mt-3 text-gray-700">
            {food_and_beverage?.coffee_breaks && (
              <p><strong>Coffee Breaks:</strong> {food_and_beverage.coffee_breaks}</p>
            )}
            {food_and_beverage?.working_lunch && (
              <p><strong>Working Lunch:</strong> {food_and_beverage.working_lunch}</p>
            )}
            {food_and_beverage?.dinner_options && (
              <p><strong>Dinner Options:</strong> {food_and_beverage.dinner_options}</p>
            )}
          </div>
        </Section>
      )}

      {/* Transfers */}
      {Object.values(transfers).some(v => v) && (
        <Accordion title="Transfers">
          <div className="space-y-2 text-gray-700">
            {transfers?.availability && (
              <p><strong>Availability:</strong> {transfers.availability}</p>
            )}
            {transfers?.note && (
              <p><strong>Note:</strong> {transfers.note}</p>
            )}
          </div>
        </Accordion>
      )}

      {/* Payment Terms */}
      {Object.values(payment_terms).some(v => v && (Array.isArray(v) ? v.length > 0 : v)) && (
        <Accordion title="Payment Terms">
          {payment_terms?.schedule?.length > 0 && (
            <div className="mb-4">
              <h4 className="font-semibold mb-2 text-gray-800">Payment Schedule</h4>
              <ul className="space-y-2 text-gray-700">
                {payment_terms.schedule.map((term, idx) => (
                  <li key={idx} className="flex justify-between border-b border-dotted pb-1">
                    <span>{typeof term === 'string' ? term : `${term?.milestone || 'N/A'}`}</span>
                    {typeof term === 'object' && term?.amount && <span className="font-medium">{term.amount}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="space-y-2 text-gray-700">
            {payment_terms?.final_payment_deadline && (
              <p><strong>Final Payment Deadline:</strong> {payment_terms.final_payment_deadline}</p>
            )}
            {payment_terms?.currency_note && (
              <p><strong>Currency:</strong> {payment_terms.currency_note}</p>
            )}
          </div>
        </Accordion>
      )}

      {/* Cancellation & Attrition */}
      {Object.values(cancellation_and_attrition).some(v => v && Array.isArray(v) && v.length > 0) && (
        <Accordion title="Cancellation & Attrition Policy">
          {cancellation_and_attrition?.cancellation_policy?.length > 0 && (
            <div className="mb-4">
              <h4 className="font-semibold mb-2 text-gray-800">Cancellation Policy</h4>
              <ul className="space-y-1 list-disc pl-5 text-gray-700">
                {cancellation_and_attrition.cancellation_policy.map((policy, idx) => (
                  <li key={idx}>{policy}</li>
                ))}
              </ul>
            </div>
          )}

          {cancellation_and_attrition?.attrition_policy?.length > 0 && (
            <div>
              <h4 className="font-semibold mb-2 text-gray-800">Attrition Policy</h4>
              <ul className="space-y-1 list-disc pl-5 text-gray-700">
                {cancellation_and_attrition.attrition_policy.map((policy, idx) => (
                  <li key={idx}>{policy}</li>
                ))}
              </ul>
            </div>
          )}
        </Accordion>
      )}

      {/* Billing Instructions */}
      {Object.values(billing_instructions).some(v => v && (Array.isArray(v) ? v.length > 0 : v)) && (
        <Accordion title="Billing Instructions">
          {billing_instructions?.master_bill_items?.length > 0 && (
            <div className="mb-4">
              <p className="font-semibold text-gray-800 mb-2">Master Bill Includes:</p>
              <ul className="space-y-1 list-disc pl-5 text-gray-700">
                {billing_instructions.master_bill_items.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {billing_instructions?.guest_pays?.length > 0 && (
            <div className="mb-4">
              <p className="font-semibold text-gray-800 mb-2">Guest Pays Individually:</p>
              <ul className="space-y-1 list-disc pl-5 text-gray-700">
                {billing_instructions.guest_pays.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {billing_instructions?.tax_information && (
            <p className="text-gray-700"><strong>Tax Information:</strong> {billing_instructions.tax_information}</p>
          )}
        </Accordion>
      )}

      {/* Legal Clauses */}
      {Object.values(legal_clauses).some(v => v) && (
        <Accordion title="Legal Clauses">
          <div className="space-y-4">
            {legal_clauses?.force_majeure && (
              <div>
                <h4 className="font-semibold text-gray-800 mb-2">Force Majeure</h4>
                <p className="text-gray-700 text-sm">{legal_clauses.force_majeure}</p>
              </div>
            )}

            {legal_clauses?.liability_clause && (
              <div>
                <h4 className="font-semibold text-gray-800 mb-2">Liability</h4>
                <p className="text-gray-700 text-sm">{legal_clauses.liability_clause}</p>
              </div>
            )}

            {legal_clauses?.jurisdiction && (
              <div>
                <h4 className="font-semibold text-gray-800 mb-2">Jurisdiction</h4>
                <p className="text-gray-700 text-sm">{legal_clauses.jurisdiction}</p>
              </div>
            )}

            {legal_clauses?.contract_validity && (
              <div>
                <h4 className="font-semibold text-gray-800 mb-2">Contract Validity</h4>
                <p className="text-gray-700 text-sm">{legal_clauses.contract_validity}</p>
              </div>
            )}
          </div>
        </Accordion>
      )}

      {/* Signatures */}
      <div className="mt-12 border-t-2 border-gray-800 pt-8 bg-gray-50 p-6 rounded-lg">
        <h3 className="text-2xl font-bold mb-8 text-gray-900">Acceptance & Signatures</h3>
        <div className="grid grid-cols-2 gap-12">
          <div className="text-center">
            <div className="border-b-2 border-gray-400 h-24 mb-4"></div>
            <p className="font-bold text-gray-900">{signatures?.client_representative || "Client Representative"}</p>
            <p className="text-xs text-gray-500 uppercase tracking-wider">Client Signature</p>
            <p className="text-xs text-gray-500 mt-2">Date: __________________</p>
          </div>
          <div className="text-center">
            <div className="border-b-2 border-gray-400 h-24 mb-4"></div>
            <p className="font-bold text-gray-900">{signatures?.hotel_representative || "MIIRO Hotel Representative"}</p>
            <p className="text-xs text-gray-500 uppercase tracking-wider">Hotel Signature</p>
            <p className="text-xs text-gray-500 mt-2">Date: __________________</p>
          </div>
        </div>
      </div>

    </div>
  );
});

PreviewCard.displayName = 'PreviewCard';

export default PreviewCard;