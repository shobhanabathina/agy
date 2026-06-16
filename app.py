import re
import urllib.request
import xml.etree.ElementTree as ET
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# In-memory cache for the release notes
_cached_notes = None

def clean_html_tags(html_content):
    """
    Remove HTML tags and clean up whitespace to get plain text for Twitter.
    """
    if not html_content:
        return ""
    # Replace link tags with just their text (and keep url if helpful, but for tweet brevity, just text)
    text = re.sub(r'<a[^>]*href="([^"]+)"[^>]*>(.*?)</a>', r'\2 (\1)', html_content)
    # Strip all other HTML tags
    text = re.sub(r'<[^>]+>', '', text)
    # Decode HTML entities if any (like &amp; &lt; &gt;)
    text = text.replace('&lt;', '<').replace('&gt;', '>').replace('&amp;', '&').replace('&quot;', '"').replace('&#39;', "'")
    # Clean up multiple spaces and newlines
    text = re.sub(r'\s+', ' ', text)
    return text.strip()

def fetch_and_parse_notes():
    """
    Fetch the feed and parse it. Split items by <h3> tags.
    """
    try:
        req = urllib.request.Request(
            FEED_URL, 
            headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}
        )
        with urllib.request.urlopen(req, timeout=10) as response:
            xml_data = response.read()
            
        root = ET.fromstring(xml_data)
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        
        parsed_updates = []
        
        for entry in root.findall('atom:entry', ns):
            title = entry.find('atom:title', ns).text  # e.g., "June 15, 2026"
            updated_date = entry.find('atom:updated', ns).text  # e.g., "2026-06-15T00:00:00-07:00"
            
            # Extract date string for easy UI rendering (e.g. 2026-06-15)
            date_only = updated_date.split('T')[0] if updated_date else ""
            
            link_elem = entry.find("atom:link[@rel='alternate']", ns)
            if link_elem is None:
                link_elem = entry.find("atom:link", ns)
            link = link_elem.get('href') if link_elem is not None else "https://cloud.google.com/bigquery/docs/release-notes"
            
            content_elem = entry.find('atom:content', ns)
            content_html = content_elem.text if (content_elem is not None and content_elem.text) else ""
            
            if content_html and '<h3>' in content_html:
                # Split content by <h3> headers.
                # re.split keeps the matched <h3> tags as separate elements in the output list.
                parts = re.split(r'(<h3>.*?</h3>)', content_html)
                
                # Iterate through pairs: parts[i] is the header, parts[i+1] is the description
                idx = 0
                for i in range(1, len(parts), 2):
                    header = parts[i]
                    desc_html = parts[i+1] if i+1 < len(parts) else ""
                    
                    # Clean type name (e.g., <h3>Feature</h3> -> Feature)
                    update_type = re.sub(r'</?h3>', '', header).strip()
                    
                    # Skip deprecated updates
                    if update_type.lower() == 'deprecated':
                        continue
                    
                    desc_text = clean_html_tags(desc_html)
                    if not desc_text and not desc_html:
                        continue
                        
                    # Create a unique ID for the sub-update
                    item_id = f"{date_only}_{update_type.lower()}_{idx}"
                    
                    # If the sub-update has an anchor in the entry, append it or use the base link
                    sub_link = f"{link}#{title.replace(' ', '_')}" if title else link
                    
                    parsed_updates.append({
                        "id": item_id,
                        "date_str": title,
                        "date_iso": date_only,
                        "type": update_type,
                        "content_html": desc_html.strip(),
                        "content_text": desc_text,
                        "link": sub_link
                    })
                    idx += 1
            else:
                # No <h3> sub-sections, parse the entire text as one update
                desc_text = clean_html_tags(content_html)
                if desc_text or content_html:
                    parsed_updates.append({
                        "id": f"{date_only}_update_0",
                        "date_str": title,
                        "date_iso": date_only,
                        "type": "Update",
                        "content_html": content_html.strip(),
                        "content_text": desc_text,
                        "link": link
                    })
                    
        return parsed_updates
    except Exception as e:
        print(f"Error fetching/parsing release notes: {e}")
        raise e

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/notes')
def get_notes():
    global _cached_notes
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    
    if _cached_notes is None or force_refresh:
        try:
            _cached_notes = fetch_and_parse_notes()
        except Exception as e:
            return jsonify({
                "success": False,
                "error": str(e)
            }), 500
            
    return jsonify({
        "success": True,
        "notes": _cached_notes
    })

if __name__ == '__main__':
    app.run(debug=True, port=5000)
