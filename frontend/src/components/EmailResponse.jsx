import React, { useState } from 'react';
import { Copy, Check } from 'lucide-react';

const EmailResponse = ({ emailContent, proposal }) => {
    const [copied, setCopied] = useState(false);

    const handleCopy = async (text) => {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch (err) {
            console.error('Failed to copy text: ', err);
        }
    };

    // 1. If we have a specific email content (from LLM), prioritize that
    if (emailContent) {
        return (
            <div className="bg-white rounded-lg border border-gray-200 shadow-sm h-full flex flex-col">
                <div className="flex items-center justify-between p-4 border-b border-gray-100 bg-gray-50 rounded-t-lg">
                    <h3 className="font-semibold text-gray-700">Quick Reply Email Draft</h3>
                    <button
                        onClick={() => handleCopy(emailContent)}
                        className={`flex items-center gap-2 px-3 py-1.5 text-sm font-medium rounded-md transition-all ${copied ? 'bg-green-100 text-green-700' : 'bg-white border hover:bg-gray-50 text-gray-700'
                            }`}
                    >
                        {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                        {copied ? 'Copied' : 'Copy Text'}
                    </button>
                </div>
                <div className="p-6 overflow-y-auto flex-1 font-sans text-gray-800 leading-relaxed whitespace-pre-wrap">
                    {emailContent}
                </div>
            </div>
        );
    }

    // 2. Fallback: If no custom email, but we have a structured proposal, show hotel summary
    if (proposal && typeof proposal === 'object') {
        const gi = proposal.general_group_information || {};
        const acc = proposal.accommodation || {};
        const me = proposal.meeting_and_event_details || {};
        const fnb = proposal.food_and_beverage || {};
        const transfers = proposal.transfers || {};

        const summaryLines = [
            `Total Delegates: ${gi.pax || '—'}`,
            `Dates: ${gi.stay_dates || '—'}`,
            `Room Categories & Rates: ${(acc.room_types || []).map(r => `${r.type || r.category || ''}: ${r.rate || ''}`).join('; ') || '—'}`,
            `Meeting & Events: ${me.summary || (me.venues || []).map(v => typeof v === 'string' ? v : v.name).join(', ') || '—'}`,
            `F&B Options: ${fnb.summary || (fnb.restaurants || []).map(r => typeof r === 'string' ? r : r.name).join(', ') || '—'}`,
            `Transfers: ${transfers.availability || (Array.isArray(transfers) ? transfers.map(t => t.vehicle + ' ' + (t.rate || '')).join('; ') : '—')}`,
            `Payment Terms: ${(proposal.payment_terms && (proposal.payment_terms.schedule || proposal.payment_terms.final_payment_deadline)) ? 'See proposed schedule' : '—'}`,
            `Cancellation Policy: ${(proposal.cancellation_and_attrition?.cancellation_policy || []).join(' ; ') || '—'}`
        ].join('\n');

        return (
            <div className="bg-white rounded-lg border border-gray-200 shadow-sm h-full flex flex-col">
                <div className="flex items-center justify-between p-4 border-b border-gray-100 bg-gray-50 rounded-t-lg">
                    <h3 className="font-semibold text-gray-700">Hotel Proposal Summary (Quick Reply)</h3>
                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => handleCopy(summaryLines)}
                            className={`flex items-center gap-2 px-3 py-1.5 text-sm font-medium rounded-md transition-all ${copied ? 'bg-green-100 text-green-700' : 'bg-white border hover:bg-gray-50 text-gray-700'}`}
                        >
                            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                            {copied ? 'Copied' : 'Copy Summary'}
                        </button>
                        <a
                            href="#"
                            onClick={(e) => {
                                e.preventDefault();
                                // trigger download via API
                                fetch('/api/download-solution', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ proposal }) })
                                    .then(r => r.blob())
                                    .then(blob => {
                                        const url = window.URL.createObjectURL(blob);
                                        const a = document.createElement('a');
                                        a.href = url;
                                        a.download = 'hotel_group_proposal.docx';
                                        document.body.appendChild(a);
                                        a.click();
                                        a.remove();
                                        window.URL.revokeObjectURL(url);
                                    }).catch(err => console.error(err));
                            }}
                            className="inline-flex items-center px-3 py-1.5 border rounded-md text-sm bg-white hover:bg-gray-50"
                        >
                            Download full proposal (DOCX)
                        </a>
                    </div>
                </div>
                <div className="p-6 overflow-y-auto flex-1 font-sans text-gray-800 leading-relaxed whitespace-pre-wrap">
                    <strong>Thank you for your enquiry. Please find below our proposed availability and pricing:</strong>
                    <pre className="mt-3 whitespace-pre-wrap text-sm">{summaryLines}</pre>
                </div>
            </div>
        );
    }

    // 3. Fallback: No email and no proposal data
    return (
        <div className="flex flex-col items-center justify-center p-12 text-gray-400 border border-dashed rounded-lg bg-gray-50 h-full">
            <p>No email response generated yet.</p>
            <p className="text-sm">Generate a Hotel MICE Proposal to see an email draft here.</p>
        </div>
    );
};

export default EmailResponse;
