from tools.tavily_tool import tavily_search
from tools.flight_tool import search_flights
# res = tavily_search("Best hotels in India")

res = search_flights("Plan a 7 day japan trip from India")
print(res)